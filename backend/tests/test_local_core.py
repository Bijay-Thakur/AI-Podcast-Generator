import hashlib
import io
import json
import shutil
import sqlite3
import uuid
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from voxgen.config import Config
from voxgen.domain.models import Dialogue, Turn
from voxgen.infrastructure.audio import RATE, assemble, wav_frames
from voxgen.infrastructure.db import Database, now
from voxgen.main import create_app
from voxgen.worker import Worker


def client(tmp_path):
    return TestClient(create_app(Config(data_dir=tmp_path))), {"x-voxgen-local": "1"}


def test_speech_review_is_explicit_and_bound_to_installed_checkpoint(
    tmp_path, monkeypatch
):
    checkpoint = tmp_path / "kitten_tts_mini_v0_8.onnx"
    checkpoint.write_bytes(b"installed-local-weight")
    digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    monkeypatch.setenv("VOXGEN_KITTEN_CHECKPOINT_PATH", str(checkpoint))
    monkeypatch.delenv("VOXGEN_KITTEN_TERMS_REVIEWED", raising=False)
    monkeypatch.delenv("VOXGEN_KITTEN_CHECKPOINT_SHA256", raising=False)
    api = TestClient(
        create_app(Config(data_dir=tmp_path, speech_url="http://127.0.0.1:1"))
    )
    headers = {"x-voxgen-local": "1"}
    status = api.get("/api/v1/speech-review").json()
    review_input = {
        "acknowledged": True,
        "intended_use": "personal",
        "expected_digest": digest,
    }
    assert status == {
        "model": "KittenML/kitten-tts-mini-0.8",
        "checkpoint_sha256": digest,
        "reviewed": False,
    }
    assert (
        api.post(
            "/api/v1/speech-review",
            json=review_input,
        ).status_code
        == 403
    )
    assert (
        api.post(
            "/api/v1/speech-review",
            headers=headers,
            json={**review_input, "acknowledged": False},
        ).status_code
        == 422
    )
    assert (
        api.post(
            "/api/v1/speech-review",
            headers=headers,
            json={**review_input, "expected_digest": "0" * 64},
        ).status_code
        == 409
    )
    project = api.post(
        "/api/v1/projects",
        headers=headers,
        json={"title": "Voice test", "topic": "Local speech"},
    ).json()
    dialogue = Dialogue(
        title="Voice test",
        outline=["Start"],
        turns=[
            Turn(position=0, speaker="HOST", text="Hello there."),
            Turn(position=1, speaker="GUEST", text="Welcome here."),
        ],
    )
    revision = api.post(
        f"/api/v1/projects/{project['id']}/revisions",
        headers=headers,
        json={"dialogue": dialogue.model_dump()},
    ).json()
    api.post(
        f"/api/v1/projects/{project['id']}/revisions/{revision['id']}/approve",
        headers=headers,
        json={"expected_hash": revision["script_hash"]},
    )
    render_path = f"/api/v1/projects/{project['id']}/render-jobs"
    render_input = {
        "revision_id": revision["id"],
        "host_voice_id": "expr-voice-2-m",
        "guest_voice_id": "expr-voice-2-f",
        "idempotency_key": "personal-review-test",
    }
    assert (
        api.post(render_path, headers=headers, json=render_input).json()["error"][
            "code"
        ]
        == "LICENSE_REVIEW_REQUIRED"
    )
    preview_input = {
        "voice_id": "expr-voice-2-m",
        "text": "Hello from the local studio.",
    }
    assert (
        api.post("/api/v1/voice-preview", headers=headers, json=preview_input).json()[
            "error"
        ]["code"]
        == "LICENSE_REVIEW_REQUIRED"
    )
    response = api.post(
        "/api/v1/speech-review",
        headers=headers,
        json=review_input,
    )
    assert response.status_code == 200
    assert response.json()["reviewed"] is True
    assert api.get("/api/v1/speech-review").json()["reviewed"] is True
    assert (
        api.post("/api/v1/voice-preview", headers=headers, json=preview_input).json()[
            "error"
        ]["code"]
        == "SPEECH_UNAVAILABLE"
    )
    assert (
        api.post(render_path, headers=headers, json=render_input).json()["error"][
            "code"
        ]
        == "SPEECH_UNAVAILABLE"
    )
    checkpoint.write_bytes(b"changed-local-weight")
    assert api.get("/api/v1/speech-review").json()["reviewed"] is False


def test_projects_revisions_approval_and_security(tmp_path):
    api, headers = client(tmp_path)
    assert api.get("/api/v1/health/live").json() == {"status": "ok"}
    assert (
        api.post(
            "/api/v1/projects", json={"title": "A", "topic": "Local AI"}
        ).status_code
        == 403
    )
    assert (
        api.get("/api/v1/projects", headers={"Host": "evil.example"}).status_code == 403
    )
    assert (
        api.post(
            "/api/v1/projects", headers=headers, content=b"x" * 2_000_001
        ).status_code
        == 413
    )
    assert (
        api.post(
            "/api/v1/projects",
            headers={**headers, "Origin": "https://evil.example"},
            json={"title": "A", "topic": "Local AI"},
        ).status_code
        == 403
    )
    created = api.post(
        "/api/v1/projects", headers=headers, json={"title": "A", "topic": "Local AI"}
    )
    assert created.status_code == 201
    project_id = created.json()["id"]
    assert len(api.get("/api/v1/projects").json()) == 1
    dialogue = Dialogue(
        title="A",
        outline=["Introduction"],
        turns=[
            Turn(position=0, speaker="HOST", text="Hello there."),
            Turn(position=1, speaker="GUEST", text="Welcome to local AI."),
        ],
    )
    first = api.post(
        f"/api/v1/projects/{project_id}/revisions",
        headers=headers,
        json={"dialogue": dialogue.model_dump()},
    )
    assert first.status_code == 201
    revision = first.json()
    assert (
        api.post(
            f"/api/v1/projects/{project_id}/revisions/{revision['id']}/approve",
            headers=headers,
            json={"expected_hash": "0" * 64},
        ).status_code
        == 409
    )
    changed = dialogue.model_copy(deep=True)
    changed.turns[0].text = "A different introduction."
    second = api.post(
        f"/api/v1/projects/{project_id}/revisions",
        headers=headers,
        json={
            "parent_id": revision["id"],
            "expected_parent_hash": revision["script_hash"],
            "dialogue": changed.model_dump(),
        },
    )
    assert second.status_code == 201
    assert (
        api.post(
            f"/api/v1/projects/{project_id}/revisions/{revision['id']}/approve",
            headers=headers,
            json={"expected_hash": revision["script_hash"]},
        ).status_code
        == 409
    )
    approved = api.post(
        f"/api/v1/projects/{project_id}/revisions/{second.json()['id']}/approve",
        headers=headers,
        json={"expected_hash": second.json()["script_hash"]},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert api.get(
        f"/api/v1/projects/{project_id}/artifacts/../../secret"
    ).status_code in (404, 400)
    assert (
        api.delete(f"/api/v1/projects/{project_id}", headers=headers).status_code == 422
    )
    assert (
        api.delete(
            f"/api/v1/projects/{project_id}?confirm=true", headers=headers
        ).status_code
        == 200
    )
    missing = api.get(f"/api/v1/projects/{project_id}")
    assert missing.status_code == 404
    assert missing.json()["error"]["request_id"]


def test_artifact_path_cannot_escape_project_root(tmp_path):
    api, headers = client(tmp_path)
    project = api.post(
        "/api/v1/projects", headers=headers, json={"title": "A", "topic": "Local AI"}
    ).json()
    outside = tmp_path / "outside.txt"
    outside.write_text("private", encoding="utf-8")
    job_id, artifact_id = str(uuid.uuid4()), str(uuid.uuid4())
    db = Database(tmp_path / "voxgen.sqlite3")
    with db.transaction() as con:
        con.execute(
            "INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                job_id,
                project["id"],
                None,
                "outline",
                "completed",
                "completed",
                100,
                1,
                "path-test-12345",
                "{}",
                None,
                None,
                0,
                None,
                now(),
                now(),
            ),
        )
        con.execute(
            "INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?,?)",
            (
                artifact_id,
                job_id,
                project["id"],
                "transcript",
                str(outside),
                "0" * 64,
                "text/plain",
                None,
                "complete",
            ),
        )
    assert (
        api.get(f"/api/v1/projects/{project['id']}/artifacts/{artifact_id}").status_code
        == 404
    )


def test_backup_restore(tmp_path):
    db = Database(tmp_path / "source.sqlite3")
    with db.transaction() as con:
        con.execute(
            "INSERT INTO projects VALUES(?,?,?,?,?,?,NULL)",
            (str(uuid.uuid4()), "A", "Topic", "{}", now(), now()),
        )
    backup = tmp_path / "backup.sqlite3"
    db.backup(backup)
    restored = Database(backup)
    assert restored.row("PRAGMA integrity_check")["integrity_check"] == "ok"
    assert restored.row("SELECT COUNT(*) AS n FROM projects")["n"] == 1


def test_additive_migration_snapshots_prior_database(tmp_path):
    path = tmp_path / "voxgen.sqlite3"
    with sqlite3.connect(path) as con:
        con.execute(
            "CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)"
        )
        con.execute("INSERT INTO schema_migrations VALUES(1,'2020-01-01')")
        con.execute("CREATE TABLE old_user_table(value TEXT)")
        con.execute("INSERT INTO old_user_table VALUES('preserved')")
    upgraded = Database(path)
    assert upgraded.row("SELECT MAX(version) AS v FROM schema_migrations")["v"] == 2
    assert upgraded.row("SELECT value FROM old_user_table")["value"] == "preserved"
    backups = list((tmp_path / "backups").glob("pre-migration-v1-*.sqlite3"))
    assert len(backups) == 1
    with sqlite3.connect(backups[0]) as con:
        assert con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert (
            con.execute("SELECT value FROM old_user_table").fetchone()[0] == "preserved"
        )


def make_wav(path: Path, frames: int):
    with wave.open(str(path), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(RATE)
        output.writeframes(b"\x01\x00" * frames)


def test_pcm_timeline_exact(tmp_path):
    a, b, master = (tmp_path / name for name in ("a.wav", "b.wav", "master.wav"))
    make_wav(a, 2400)
    make_wav(b, 4800)
    timeline = assemble([(a, "0", "HOST"), (b, "1", "GUEST")], master, 250)
    assert timeline[0]["start_sample"] == 0
    assert timeline[0]["end_sample"] == 2400
    assert timeline[1]["start_sample"] == 8400
    assert timeline[1]["end_sample"] == 13200
    assert wav_frames(master) == 13200


class FakeLLM:
    async def generate_outline(self, project):
        return ["Introduction", "Conclusion"]

    async def generate_dialogue(self, project, outline):
        return Dialogue(
            title=project.title,
            outline=outline,
            turns=[
                Turn(
                    position=0, speaker="HOST", text="Welcome to the show.", section=0
                ),
                Turn(
                    position=1, speaker="GUEST", text="Thanks for having me.", section=1
                ),
            ],
        ), {"prompt_version": "test", "seed": 42}

    async def model_health(self):
        return {"digest": "test-digest"}

    async def refine_turns(self, project, dialogue, section, instruction):
        changed = dialogue.model_copy(deep=True)
        changed.turns[0].text = "A revised local introduction."
        return changed, {"prompt_version": "refine-test", "seed": 42}


def test_worker_claim_idempotency_recovery(tmp_path):
    api, headers = client(tmp_path)
    project = api.post(
        "/api/v1/projects", headers=headers, json={"title": "A", "topic": "Local AI"}
    ).json()
    key = "fixed-key-12345"
    first = api.post(
        f"/api/v1/projects/{project['id']}/outline-jobs",
        headers=headers,
        json={"idempotency_key": key},
    )
    second = api.post(
        f"/api/v1/projects/{project['id']}/outline-jobs",
        headers=headers,
        json={"idempotency_key": key},
    )
    assert first.status_code == second.status_code == 202
    assert first.json()["id"] == second.json()["id"]
    worker = Worker(Config(data_dir=tmp_path), llm=FakeLLM())
    assert worker.run_once()
    complete = api.get(f"/api/v1/jobs/{first.json()['id']}").json()
    assert complete["status"] == "completed"
    assert complete["revision_id"]
    assert len(api.get(f"/api/v1/projects/{project['id']}/revisions").json()) == 1
    assert worker.run_once() is False
    with worker.db.transaction() as con:
        con.execute(
            "UPDATE jobs SET status='running',heartbeat_at='2020-01-01T00:00:00+00:00',attempt=1 WHERE id=?",
            (first.json()["id"],),
        )
    assert worker.recover() == 1
    assert api.get(f"/api/v1/jobs/{first.json()['id']}").json()["status"] == "queued"


def test_refine_and_cancel_retry(tmp_path):
    api, headers = client(tmp_path)
    project = api.post(
        "/api/v1/projects", headers=headers, json={"title": "A", "topic": "Local AI"}
    ).json()
    worker = Worker(Config(data_dir=tmp_path), llm=FakeLLM())
    api.post(
        f"/api/v1/projects/{project['id']}/outline-jobs",
        headers=headers,
        json={"idempotency_key": "outline-12345"},
    )
    worker.run_once()
    original = api.get(f"/api/v1/projects/{project['id']}/revisions").json()[0]
    refined = api.post(
        f"/api/v1/projects/{project['id']}/revisions/{original['id']}/refine-jobs",
        headers=headers,
        json={
            "section": 0,
            "instruction": "Make the opening warmer",
            "expected_hash": original["script_hash"],
            "idempotency_key": "refine-12345",
        },
    )
    assert refined.status_code == 202
    cancelled = api.post(f"/api/v1/jobs/{refined.json()['id']}/cancel", headers=headers)
    assert cancelled.json()["status"] == "cancelled"
    retry = api.post(f"/api/v1/jobs/{refined.json()['id']}/retry", headers=headers)
    assert retry.status_code == 202
    worker.run_once()
    assert api.get(f"/api/v1/jobs/{retry.json()['id']}").json()["status"] == "completed"
    revisions = api.get(f"/api/v1/projects/{project['id']}/revisions").json()
    assert len(revisions) == 2
    assert (
        revisions[0]["dialogue"]["turns"][0]["text"] == "A revised local introduction."
    )
    assert revisions[0]["dialogue"]["turns"][1] == original["dialogue"]["turns"][1]


class FakeSpeech:
    def __init__(self):
        self.calls = 0

    async def synthesize(self, text, voice_id):
        self.calls += 1
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(RATE)
            wav.writeframes(b"\x01\x00" * 2400)
        return buffer.getvalue()


def test_render_orchestration_with_mock_encoder(tmp_path, monkeypatch):
    import voxgen.worker as worker_module

    api, headers = client(tmp_path)
    project = api.post(
        "/api/v1/projects", headers=headers, json={"title": "A", "topic": "Local AI"}
    ).json()
    worker = Worker(Config(data_dir=tmp_path), llm=FakeLLM(), speech=FakeSpeech())
    api.post(
        f"/api/v1/projects/{project['id']}/outline-jobs",
        headers=headers,
        json={"idempotency_key": "outline-12345"},
    )
    worker.run_once()
    revision = api.get(f"/api/v1/projects/{project['id']}/revisions").json()[0]
    api.post(
        f"/api/v1/projects/{project['id']}/revisions/{revision['id']}/approve",
        headers=headers,
        json={"expected_hash": revision["script_hash"]},
    )

    def fake_normalize(source, target):
        shutil.copy2(source, target)
        return wav_frames(target)

    def fake_encode(raw, wav, mp3):
        shutil.copy2(raw, wav)
        mp3.write_bytes(b"mock encoder output, not valid MP3")

    monkeypatch.setattr(worker_module, "normalize_segment", fake_normalize)
    monkeypatch.setattr(worker_module, "master_and_encode", fake_encode)
    job_id = str(uuid.uuid4())
    config = {
        "revision_id": revision["id"],
        "revision_hash": revision["script_hash"],
        "host_voice_id": "host",
        "guest_voice_id": "guest",
        "speech_model": "kittentts",
        "checkpoint_sha256": "a" * 64,
        "pause_ms": 250,
    }
    with worker.db.transaction() as con:
        con.execute(
            "INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                job_id,
                project["id"],
                revision["id"],
                "render",
                "queued",
                "queued",
                0,
                0,
                "render-12345",
                json.dumps(config),
                None,
                None,
                0,
                None,
                now(),
                now(),
            ),
        )
    assert worker.run_once()
    detail = api.get(f"/api/v1/jobs/{job_id}").json()
    assert detail["status"] == "completed"
    assert {asset["kind"] for asset in detail["artifacts"]} == {
        "wav",
        "mp3",
        "manifest",
        "transcript",
    }
    manifest_id = next(
        asset["id"] for asset in detail["artifacts"] if asset["kind"] == "manifest"
    )
    manifest = api.get(
        f"/api/v1/projects/{project['id']}/artifacts/{manifest_id}"
    ).json()
    assert manifest["timeline"][1]["start_sample"] == 8400
    assert worker.speech.calls == 2
