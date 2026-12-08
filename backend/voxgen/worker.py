"""Separate single-machine worker; start with `python -m voxgen.worker`."""

import asyncio
import json
import logging
import os
import sqlite3
import threading
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from voxgen.config import Config
from voxgen.domain.models import Dialogue, ProjectInput, canonical_hash
from voxgen.infrastructure.audio import (
    AudioError,
    assemble,
    master_and_encode,
    normalize_segment,
    sha256,
)
from voxgen.infrastructure.db import Database, now
from voxgen.infrastructure.llm import LocalModelError, OllamaProvider
from voxgen.infrastructure.speech import SpeechError, VoiceStudioProvider


def timestamp_age(value: str | None) -> float:
    if not value:
        return 1e9
    return (datetime.now(UTC) - datetime.fromisoformat(value)).total_seconds()


class Worker:
    def __init__(self, config: Config | None = None, *, llm=None, speech=None):
        self.config = config or Config.load()
        self.config.ensure()
        self.db = Database(self.config.data_dir / "voxgen.sqlite3")
        self.owner = str(uuid.uuid4())
        self.llm = llm or OllamaProvider(self.config)
        self.speech = speech or VoiceStudioProvider(self.config)

    def acquire(self) -> bool:
        with self.db.transaction() as con:
            row = con.execute(
                "SELECT owner,heartbeat_at FROM worker_lock WHERE singleton=1"
            ).fetchone()
            if (
                row["owner"]
                and row["owner"] != self.owner
                and timestamp_age(row["heartbeat_at"]) < 30
            ):
                return False
            con.execute(
                "UPDATE worker_lock SET owner=?,heartbeat_at=? WHERE singleton=1",
                (self.owner, now()),
            )
        return True

    def heartbeat(self, job_id: str | None = None) -> None:
        with self.db.transaction() as con:
            con.execute(
                "UPDATE worker_lock SET heartbeat_at=? WHERE singleton=1 AND owner=?",
                (now(), self.owner),
            )
            if job_id:
                con.execute(
                    "UPDATE jobs SET heartbeat_at=? WHERE id=? AND lease_owner=?",
                    (now(), job_id, self.owner),
                )

    def recover(self) -> int:
        with self.db.transaction() as con:
            rows = con.execute(
                "SELECT id,heartbeat_at,attempt FROM jobs WHERE status IN ('running','cancelling')"
            ).fetchall()
            recovered = 0
            for row in rows:
                if timestamp_age(row["heartbeat_at"]) > 90:
                    status = "queued" if row["attempt"] < 3 else "failed"
                    con.execute(
                        "UPDATE jobs SET status=?,stage='recovered',lease_owner=NULL,updated_at=?,failure_code=? WHERE id=?",
                        (
                            status,
                            now(),
                            "INTERRUPTED" if status == "failed" else None,
                            row["id"],
                        ),
                    )
                    recovered += 1
            return recovered

    def claim(self) -> dict | None:
        with self.db.transaction() as con:
            row = con.execute(
                "SELECT * FROM jobs WHERE status='queued' OR (status='retry_wait' AND updated_at<=? AND cancel_requested=0) ORDER BY created_at LIMIT 1",
                (now(),),
            ).fetchone()
            if not row:
                return None
            con.execute(
                "UPDATE jobs SET status='running',stage='starting',attempt=attempt+1,lease_owner=?,heartbeat_at=?,updated_at=? WHERE id=?",
                (self.owner, now(), now(), row["id"]),
            )
            return dict(
                con.execute("SELECT * FROM jobs WHERE id=?", (row["id"],)).fetchone()
            )

    def progress(self, job_id: str, stage: str, percent: int) -> None:
        with self.db.transaction() as con:
            con.execute(
                "UPDATE jobs SET stage=?,progress=?,updated_at=? WHERE id=? AND lease_owner=?",
                (stage, percent, now(), job_id, self.owner),
            )
            con.execute(
                "INSERT INTO events(job_id,event_type,message_code,created_at) VALUES(?,?,?,?)",
                (job_id, "progress", stage.upper(), now()),
            )
        self.heartbeat(job_id)

    def cancelled(self, job_id: str) -> bool:
        row = self.db.row("SELECT cancel_requested FROM jobs WHERE id=?", (job_id,))
        return bool(row and row["cancel_requested"])

    def run_once(self) -> bool:
        if not self.acquire():
            return False
        self.recover()
        job = self.claim()
        if not job:
            self.heartbeat()
            return False
        stop_heartbeat = threading.Event()

        def keep_lease() -> None:
            while not stop_heartbeat.wait(10):
                try:
                    self.heartbeat(job["id"])
                except sqlite3.Error:
                    logging.getLogger(__name__).warning(
                        "Worker heartbeat failed for job %s", job["id"]
                    )

        ticker = threading.Thread(target=keep_lease, daemon=True)
        ticker.start()
        try:
            if job["kind"] == "outline":
                asyncio.run(self._outline(job))
            elif job["kind"] == "refine":
                asyncio.run(self._refine(job))
            elif job["kind"] == "render":
                asyncio.run(self._render(job))
            else:
                raise RuntimeError("Unknown job kind")
            with self.db.transaction() as con:
                if con.execute(
                    "SELECT cancel_requested FROM jobs WHERE id=?", (job["id"],)
                ).fetchone()[0]:
                    con.execute(
                        "UPDATE jobs SET status='cancelled',stage='cancelled',updated_at=? WHERE id=?",
                        (now(), job["id"]),
                    )
                else:
                    con.execute(
                        "UPDATE jobs SET status='completed',stage='completed',progress=100,updated_at=? WHERE id=? AND lease_owner=?",
                        (now(), job["id"], self.owner),
                    )
        except Exception as exc:  # noqa: BLE001 - job boundary must record every terminal failure
            code = type(exc).__name__.upper()[:60]
            with self.db.transaction() as con:
                if con.execute(
                    "SELECT cancel_requested FROM jobs WHERE id=?", (job["id"],)
                ).fetchone()[0]:
                    con.execute(
                        "UPDATE jobs SET status='cancelled',stage='cancelled',updated_at=? WHERE id=?",
                        (now(), job["id"]),
                    )
                elif (
                    isinstance(exc, (LocalModelError, SpeechError, AudioError))
                    and job["attempt"] < 3
                ):
                    retry_at = (
                        datetime.now(UTC) + timedelta(seconds=5 * job["attempt"])
                    ).isoformat()
                    con.execute(
                        "UPDATE jobs SET status='retry_wait',stage='retry_wait',failure_code=?,updated_at=? WHERE id=?",
                        (code, retry_at, job["id"]),
                    )
                else:
                    con.execute(
                        "UPDATE jobs SET status='failed',stage='failed',failure_code=?,updated_at=? WHERE id=?",
                        (code, now(), job["id"]),
                    )
                con.execute(
                    "INSERT INTO events(job_id,event_type,message_code,created_at) VALUES(?,?,?,?)",
                    (job["id"], "error", code, now()),
                )
        finally:
            stop_heartbeat.set()
            ticker.join(timeout=1)
        return True

    async def _outline(self, job: dict) -> None:
        project_row = self.db.row(
            "SELECT * FROM projects WHERE id=? AND deleted_at IS NULL",
            (job["project_id"],),
        )
        if not project_row:
            raise RuntimeError("Project missing")
        project = ProjectInput.model_validate_json(project_row["config_json"])
        self.progress(job["id"], "outline", 10)
        outline = await self.llm.generate_outline(project)
        if self.cancelled(job["id"]):
            return
        self.progress(job["id"], "dialogue", 30)
        dialogue, metadata = await self.llm.generate_dialogue(project, outline)
        if self.cancelled(job["id"]):
            return
        model_health = await self.llm.model_health()
        identifier = str(uuid.uuid4())
        with self.db.transaction() as con:
            con.execute(
                "INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)",
                (
                    identifier,
                    job["project_id"],
                    None,
                    dialogue.model_dump_json(),
                    canonical_hash(dialogue.model_dump()),
                    "draft",
                    metadata["prompt_version"],
                    self.config.llm_model,
                    model_health.get("digest"),
                    metadata["seed"],
                    now(),
                ),
            )
            con.execute(
                "UPDATE jobs SET revision_id=? WHERE id=?", (identifier, job["id"])
            )
        self.progress(job["id"], "review_required", 95)

    async def _render(self, job: dict) -> None:
        revision_row = self.db.row(
            "SELECT * FROM revisions WHERE id=? AND status='approved'",
            (job["revision_id"],),
        )
        if not revision_row:
            raise RuntimeError("Approved revision missing")
        dialogue = Dialogue.model_validate_json(revision_row["dialogue_json"])
        config = json.loads(job["config_json"])
        if config["revision_hash"] != revision_row["script_hash"]:
            raise RuntimeError("Revision hash changed")
        root = self.config.data_dir / "projects" / job["project_id"]
        work = root / "jobs" / job["id"]
        work.mkdir(parents=True, exist_ok=True)
        segments: list[tuple[Path, str, str]] = []
        for index, turn in enumerate(dialogue.turns):
            if self.cancelled(job["id"]):
                return
            voice = (
                config["host_voice_id"]
                if turn.speaker == "HOST"
                else config["guest_voice_id"]
            )
            cache_key = canonical_hash(
                {
                    "text": turn.text,
                    "voice": voice,
                    "engine": config["speech_model"],
                    "checkpoint": config["checkpoint_sha256"],
                    "sample_rate": 24000,
                }
            )
            cached = self.db.row(
                "SELECT * FROM segments WHERE cache_key=? ORDER BY rowid DESC LIMIT 1",
                (cache_key,),
            )
            path = work / f"{index:04d}.wav"
            if cached:
                candidate = Path(cached["path"]).resolve()
                if (
                    candidate.is_relative_to(self.config.data_dir / "projects")
                    and candidate.is_file()
                    and sha256(candidate) == cached["sha256"]
                ):
                    path = candidate
            if path == work / f"{index:04d}.wav":
                wav = await self.speech.synthesize(turn.text, voice)
                raw = work / f"{index:04d}.raw.wav"
                raw.write_bytes(wav)
                frames = normalize_segment(raw, path)
                raw.unlink(missing_ok=True)
            else:
                from voxgen.infrastructure.audio import wav_frames

                frames = wav_frames(path)
            with self.db.transaction() as con:
                con.execute(
                    "INSERT OR REPLACE INTO segments VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (
                        str(uuid.uuid4()),
                        job["id"],
                        index,
                        cache_key,
                        str(path),
                        sha256(path),
                        frames,
                        24000,
                        voice,
                        config["speech_model"],
                    ),
                )
            segments.append((path, str(index), turn.speaker))
            self.progress(
                job["id"], "speech", 30 + int(55 * (index + 1) / len(dialogue.turns))
            )
        if self.cancelled(job["id"]):
            return
        self.progress(job["id"], "mix", 88)
        raw_master = work / "master.raw.wav"
        timeline = assemble(segments, raw_master, config["pause_ms"])
        final = root / "final"
        final.mkdir(parents=True, exist_ok=True)
        wav_path = final / f"{job['id']}.wav"
        mp3_path = final / f"{job['id']}.mp3"
        master_and_encode(raw_master, wav_path, mp3_path)
        if self.cancelled(job["id"]):
            return
        self.progress(job["id"], "publish", 97)
        project_row = self.db.row(
            "SELECT config_json FROM projects WHERE id=?", (job["project_id"],)
        )
        manifest = {
            "schema_version": "1.0",
            "project_id": job["project_id"],
            "project_config": json.loads(project_row["config_json"])
            if project_row
            else None,
            "job_id": job["id"],
            "revision_id": job["revision_id"],
            "revision_hash": revision_row["script_hash"],
            "llm_model": revision_row["model_id"],
            "llm_digest": revision_row["model_digest"],
            "prompt_version": revision_row["prompt_version"],
            "seed": revision_row["seed"],
            "speech_model": config["speech_model"],
            "checkpoint_sha256": config["checkpoint_sha256"],
            "voices": {
                "HOST": config["host_voice_id"],
                "GUEST": config["guest_voice_id"],
            },
            "sample_rate": 24000,
            "timeline": timeline,
            "artifacts": {"wav": sha256(wav_path), "mp3": sha256(mp3_path)},
        }
        manifest_path = final / f"{job['id']}.json"
        temp_manifest = manifest_path.with_suffix(".tmp.json")
        temp_manifest.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        os.replace(temp_manifest, manifest_path)
        transcript = final / f"{job['id']}.txt"
        temp_transcript = transcript.with_suffix(".tmp.txt")
        temp_transcript.write_text(
            "\n".join(f"{turn.speaker}: {turn.text}" for turn in dialogue.turns),
            encoding="utf-8",
        )
        os.replace(temp_transcript, transcript)
        with self.db.transaction() as con:
            for kind, path, content_type in (
                ("wav", wav_path, "audio/wav"),
                ("mp3", mp3_path, "audio/mpeg"),
                ("manifest", manifest_path, "application/json"),
                ("transcript", transcript, "text/plain"),
            ):
                con.execute(
                    "INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?,?)",
                    (
                        str(uuid.uuid4()),
                        job["id"],
                        job["project_id"],
                        kind,
                        str(path),
                        sha256(path),
                        content_type,
                        timeline[-1]["end_sample"] if kind in {"wav", "mp3"} else None,
                        "complete",
                    ),
                )

    async def _refine(self, job: dict) -> None:
        row = self.db.row(
            "SELECT * FROM revisions WHERE id=? AND project_id=?",
            (job["revision_id"], job["project_id"]),
        )
        project_row = self.db.row(
            "SELECT * FROM projects WHERE id=? AND deleted_at IS NULL",
            (job["project_id"],),
        )
        if not row or not project_row:
            raise RuntimeError("Revision or project missing")
        config = json.loads(job["config_json"])
        if row["script_hash"] != config["expected_hash"]:
            raise RuntimeError("Revision hash changed")
        self.progress(job["id"], "refine", 20)
        dialogue, metadata = await self.llm.refine_turns(
            ProjectInput.model_validate_json(project_row["config_json"]),
            Dialogue.model_validate_json(row["dialogue_json"]),
            config["section"],
            config["instruction"],
        )
        if self.cancelled(job["id"]):
            return
        model_health = await self.llm.model_health()
        identifier = str(uuid.uuid4())
        with self.db.transaction() as con:
            con.execute(
                "INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)",
                (
                    identifier,
                    job["project_id"],
                    job["revision_id"],
                    dialogue.model_dump_json(),
                    canonical_hash(dialogue.model_dump()),
                    "draft",
                    metadata["prompt_version"],
                    self.config.llm_model,
                    model_health.get("digest"),
                    metadata["seed"],
                    now(),
                ),
            )
            con.execute(
                "UPDATE jobs SET revision_id=? WHERE id=?", (identifier, job["id"])
            )
        self.progress(job["id"], "review_required", 95)

    def loop(self) -> None:
        deadline = time.monotonic() + 35
        while not self.acquire():
            if time.monotonic() >= deadline:
                raise SystemExit("Another VoxGen worker holds the local lease")
            time.sleep(2)
        try:
            while True:
                if not self.run_once():
                    time.sleep(2)
        finally:
            with self.db.transaction() as con:
                con.execute(
                    "UPDATE worker_lock SET owner=NULL,heartbeat_at=NULL WHERE singleton=1 AND owner=?",
                    (self.owner,),
                )


if __name__ == "__main__":
    Worker().loop()
