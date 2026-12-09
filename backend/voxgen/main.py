import hashlib
import json
import os
import shutil
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response

from voxgen.config import Config
from voxgen.domain.models import (
    ApproveInput,
    OutlineInput,
    ProjectInput,
    RefineInput,
    RenderInput,
    RevisionInput,
    SpeechReviewInput,
    VoicePreviewInput,
    canonical_hash,
)
from voxgen.infrastructure.audio import sha256
from voxgen.infrastructure.db import (
    Database,
    decode_job,
    decode_project,
    decode_revision,
    now,
)
from voxgen.infrastructure.speech import SpeechError, VoiceStudioProvider

request_id_context: ContextVar[str] = ContextVar("request_id", default="")
KITTEN_REVISION = "c02725660cea441db4c383af69f1f26f5cd00947"


def api_error(
    status: int, code: str, message: str, request_id: str = "", retryable: bool = False
) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={
            "error": {
                "code": code,
                "message": message,
                "retryable": retryable,
                "request_id": request_id or request_id_context.get(),
            }
        },
    )


def valid_uuid(value: str) -> str | None:
    try:
        return str(UUID(value)) if str(UUID(value)) == value else None
    except ValueError:
        return None


def create_app(config: Config | None = None) -> FastAPI:
    cfg = config or Config.load()
    cfg.ensure()
    db = Database(cfg.data_dir / "voxgen.sqlite3")
    app = FastAPI(
        title="VoxGen Local",
        version="0.1.0",
        docs_url="/api/v1/docs",
        openapi_url="/api/v1/openapi.json",
    )
    app.state.db = db
    app.state.config = cfg

    @app.middleware("http")
    async def guard(request: Request, call_next):
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id
        request_id_context.set(request_id)
        host = request.headers.get("host", "").split(":")[0].lower()
        if host not in {"127.0.0.1", "localhost", "testserver"}:
            return api_error(
                403, "HOST_FORBIDDEN", "Only loopback access is supported", request_id
            )
        origin = request.headers.get("origin")
        if origin and origin not in {
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        }:
            return api_error(
                403, "ORIGIN_FORBIDDEN", "This origin is not allowed", request_id
            )
        if request.method in {"POST", "PATCH", "PUT", "DELETE"}:
            if request.headers.get("x-voxgen-local") != "1":
                return api_error(
                    403,
                    "LOCAL_HEADER_REQUIRED",
                    "Local request header is required",
                    request_id,
                )
            length = request.headers.get("content-length")
            if length and (not length.isdecimal() or int(length) > 2_000_000):
                return api_error(
                    413, "PAYLOAD_TOO_LARGE", "Request exceeds 2 MB", request_id
                )
            body = await request.body()
            if len(body) > 2_000_000:
                return api_error(
                    413, "PAYLOAD_TOO_LARGE", "Request exceeds 2 MB", request_id
                )
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        return api_error(
            422,
            "VALIDATION_ERROR",
            "Request validation failed: "
            + "; ".join(str(e["loc"][-1]) for e in exc.errors()[:4]),
            request.state.request_id,
        )

    @app.exception_handler(Exception)
    async def internal_error(request: Request, exc: Exception):
        return api_error(
            500,
            "INTERNAL_ERROR",
            "An internal error occurred",
            getattr(request.state, "request_id", ""),
        )

    @app.get("/api/v1/health/live")
    async def live():
        return {"status": "ok"}

    async def local_get(url: str) -> dict | None:
        try:
            async with httpx.AsyncClient(
                timeout=8, follow_redirects=False, trust_env=False
            ) as client:
                response = await client.get(url)
                response.raise_for_status()
                return response.json()
        except (httpx.HTTPError, ValueError):
            return None

    def speech_installed(data: dict | list | None) -> bool:
        values = data.get("data", []) if isinstance(data, dict) else data or []
        return any(
            isinstance(item, dict) and item.get("id") == cfg.speech_model
            for item in values
        )

    def checkpoint_digest() -> str | None:
        """Hash the exact local KittenTTS weight file without downloading it."""
        custom = os.environ.get("VOXGEN_KITTEN_CHECKPOINT_PATH")
        if custom:
            candidates = [Path(custom)]
        else:
            local_app = os.environ.get("LOCALAPPDATA")
            cache = (
                Path(local_app) / "OmniVoice" / "hf_cache"
                if local_app
                else Path.home() / ".cache" / "huggingface" / "hub"
            )
            repo = cache / "models--KittenML--kitten-tts-mini-0.8" / "snapshots"
            candidates = [repo / KITTEN_REVISION / "kitten_tts_mini_v0_8.onnx"]
        for path in candidates:
            try:
                if not path.is_file():
                    continue
                digest = hashlib.sha256()
                with path.open("rb") as source:
                    for block in iter(lambda: source.read(1024 * 1024), b""):
                        digest.update(block)
                return digest.hexdigest()
            except OSError:
                continue
        return None

    def reviewed_digest(digest: str | None) -> str | None:
        if not digest:
            return None
        recorded = db.row(
            "SELECT digest FROM model_records WHERE provider=? AND checkpoint=? AND digest=? AND accepted_at IS NOT NULL",
            ("voicestudio", "KittenML/kitten-tts-mini-0.8", digest),
        )
        if recorded:
            return digest
        if (
            os.environ.get("VOXGEN_KITTEN_TERMS_REVIEWED") == "1"
            and os.environ.get("VOXGEN_KITTEN_CHECKPOINT_SHA256", "").lower() == digest
        ):
            return digest
        return None

    @app.get("/api/v1/speech-review")
    async def speech_review():
        digest = checkpoint_digest()
        return {
            "model": "KittenML/kitten-tts-mini-0.8",
            "checkpoint_sha256": digest,
            "reviewed": bool(reviewed_digest(digest)),
        }

    @app.post("/api/v1/speech-review")
    async def record_speech_review(payload: SpeechReviewInput):
        digest = checkpoint_digest()
        if not digest:
            return api_error(
                503,
                "CHECKPOINT_MISSING",
                "The KittenTTS checkpoint is not available locally",
            )
        if payload.expected_digest.lower() != digest:
            return api_error(
                409,
                "CHECKPOINT_CHANGED",
                "The installed KittenTTS checkpoint changed. Review its terms and digest again",
            )
        with db.transaction() as con:
            con.execute(
                "INSERT INTO model_records(id,provider,checkpoint,digest,license,accepted_at,runtime_version,device) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(provider,checkpoint,digest) DO UPDATE SET accepted_at=excluded.accepted_at, license=excluded.license",
                (
                    str(uuid.uuid4()),
                    "voicestudio",
                    "KittenML/kitten-tts-mini-0.8",
                    digest,
                    "Apache-2.0 declared; personal-use review recorded",
                    now(),
                    None,
                    "cpu",
                ),
            )
        return {
            "model": "KittenML/kitten-tts-mini-0.8",
            "checkpoint_sha256": digest,
            "reviewed": True,
        }

    @app.get("/api/v1/health/ready")
    async def ready():
        ollama = await local_get(cfg.ollama_url + "/api/tags")
        speech = await local_get(cfg.speech_url + "/v1/models")
        model_ready = any(
            m.get("name") == cfg.llm_model for m in (ollama or {}).get("models", [])
        )
        disk = shutil.disk_usage(cfg.data_dir)
        digest = checkpoint_digest()
        reviewed = bool(reviewed_digest(digest))
        lease = db.row("SELECT owner,heartbeat_at FROM worker_lock WHERE singleton=1")
        try:
            worker_ready = bool(
                lease
                and lease["owner"]
                and lease["heartbeat_at"]
                and (
                    datetime.now(UTC) - datetime.fromisoformat(lease["heartbeat_at"])
                ).total_seconds()
                < 30
            )
        except (ValueError, TypeError):
            worker_ready = False
        result = {
            "status": "ready"
            if model_ready
            and speech_installed(speech)
            and shutil.which("ffmpeg")
            and shutil.which("ffprobe")
            and disk.free >= 1_000_000_000
            and worker_ready
            else "degraded",
            "ollama": ollama is not None,
            "speech": speech_installed(speech),
            "ffmpeg": bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),
            "disk_free_bytes": disk.free,
            "model_ready": model_ready,
            "worker": worker_ready,
            "speech_terms_reviewed": reviewed,
            "speech_checkpoint_recorded": digest is not None,
        }
        if (
            not result["speech_terms_reviewed"]
            or not result["speech_checkpoint_recorded"]
        ):
            result["status"] = "degraded"
        return result

    @app.get("/api/v1/models")
    async def models():
        tags = await local_get(cfg.ollama_url + "/api/tags")
        llm = next(
            (
                m
                for m in (tags or {}).get("models", [])
                if m.get("name") == cfg.llm_model
            ),
            None,
        )
        speech = await local_get(cfg.speech_url + "/v1/models")
        return [
            {
                "provider": "ollama",
                "id": cfg.llm_model,
                "available": llm is not None,
                "usage_allowed": True,
                "capabilities": ["dialogue"],
                "digest": llm.get("digest") if llm else None,
                "size_bytes": llm.get("size") if llm else None,
                "quantization": (llm.get("details") or {}).get("quantization_level")
                if llm
                else None,
            },
            {
                "provider": "voicestudio",
                "id": cfg.speech_model,
                "available": speech_installed(speech),
                "usage_allowed": bool(reviewed_digest(checkpoint_digest())),
                "capabilities": ["speech", "en"],
                "digest": checkpoint_digest(),
                "size_bytes": None,
                "quantization": None,
            },
        ]

    @app.get("/api/v1/voices")
    async def voices(model_id: str):
        if model_id != cfg.speech_model:
            return api_error(
                422,
                "UNSUPPORTED_MODEL",
                "Only the reviewed KittenTTS engine is supported",
            )
        data = await local_get(cfg.speech_url + "/v1/audio/voices")
        if data is None:
            return api_error(
                503,
                "SPEECH_UNAVAILABLE",
                "Start VoiceStudio and install KittenTTS",
                retryable=True,
            )
        from voxgen.infrastructure.speech import installed_preset_voices

        values = installed_preset_voices(data, model_id)
        return [
            {
                "id": v.get("id", v.get("voice_id", "")),
                "name": v.get("name", v.get("id", "")),
                "languages": v.get("languages", ["en"]),
                "cloning_supported": False,
            }
            for v in values
            if isinstance(v, dict) and v.get("id", v.get("voice_id"))
        ]

    @app.post("/api/v1/voice-preview")
    async def voice_preview(payload: VoicePreviewInput):
        digest = checkpoint_digest()
        if not reviewed_digest(digest):
            return api_error(
                403,
                "LICENSE_REVIEW_REQUIRED",
                "Review the installed KittenTTS checkpoint for personal use before previewing voices",
            )
        available = await voices(cfg.speech_model)
        if isinstance(available, JSONResponse):
            return available
        if payload.voice_id not in {voice["id"] for voice in available}:
            return api_error(
                422, "VOICE_UNAVAILABLE", "Select a voice offered by local VoiceStudio"
            )
        try:
            wav = await VoiceStudioProvider(cfg).synthesize(
                payload.text, payload.voice_id
            )
        except SpeechError:
            return api_error(
                503,
                "SPEECH_UNAVAILABLE",
                "Local VoiceStudio could not generate the preview",
                retryable=True,
            )
        return Response(
            wav, media_type="audio/wav", headers={"Cache-Control": "no-store"}
        )

    @app.post("/api/v1/projects", status_code=201)
    async def create_project(payload: ProjectInput):
        identifier = str(uuid.uuid4())
        timestamp = now()
        with db.transaction() as con:
            con.execute(
                "INSERT INTO projects VALUES(?,?,?,?,?,?,NULL)",
                (
                    identifier,
                    payload.title,
                    payload.topic,
                    payload.model_dump_json(),
                    timestamp,
                    timestamp,
                ),
            )
            for speaker in payload.speakers:
                con.execute(
                    "INSERT INTO speakers(id,project_id,speaker_key,name,persona,voice_id) VALUES(?,?,?,?,?,?)",
                    (
                        str(uuid.uuid4()),
                        identifier,
                        speaker.key,
                        speaker.name,
                        speaker.persona,
                        speaker.voice_id,
                    ),
                )
        return decode_project(
            db.row("SELECT * FROM projects WHERE id=?", (identifier,))
        )

    @app.get("/api/v1/projects")
    async def list_projects(limit: int = 30, offset: int = 0):
        if not 1 <= limit <= 100 or offset < 0:
            return api_error(422, "INVALID_PAGE", "Invalid pagination")
        return [
            decode_project(r)
            for r in db.rows(
                "SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ? OFFSET ?",
                (limit, offset),
            )
        ]

    def project_or_error(project_id: str):
        if not valid_uuid(project_id):
            return None
        return db.row(
            "SELECT * FROM projects WHERE id=? AND deleted_at IS NULL", (project_id,)
        )

    @app.get("/api/v1/projects/{project_id}")
    async def get_project(project_id: str):
        row = project_or_error(project_id)
        return (
            decode_project(row)
            if row
            else api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        )

    @app.patch("/api/v1/projects/{project_id}")
    async def update_project(project_id: str, payload: ProjectInput):
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        with db.transaction() as con:
            con.execute(
                "UPDATE projects SET title=?, topic=?, config_json=?, updated_at=? WHERE id=?",
                (
                    payload.title,
                    payload.topic,
                    payload.model_dump_json(),
                    now(),
                    project_id,
                ),
            )
            for speaker in payload.speakers:
                con.execute(
                    "UPDATE speakers SET name=?,persona=?,voice_id=? WHERE project_id=? AND speaker_key=?",
                    (
                        speaker.name,
                        speaker.persona,
                        speaker.voice_id,
                        project_id,
                        speaker.key,
                    ),
                )
        return decode_project(
            db.row("SELECT * FROM projects WHERE id=?", (project_id,))
        )

    @app.delete("/api/v1/projects/{project_id}")
    async def delete_project(project_id: str, confirm: bool = False):
        if not confirm:
            return api_error(422, "CONFIRM_REQUIRED", "Add confirm=true to soft-delete")
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        with db.transaction() as con:
            con.execute(
                "UPDATE projects SET deleted_at=?,updated_at=? WHERE id=?",
                (now(), now(), project_id),
            )
        return {"status": "deleted"}

    @app.get("/api/v1/projects/{project_id}/revisions")
    async def list_revisions(project_id: str):
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        return [
            decode_revision(r)
            for r in db.rows(
                "SELECT * FROM revisions WHERE project_id=? ORDER BY created_at DESC",
                (project_id,),
            )
        ]

    @app.post("/api/v1/projects/{project_id}/revisions", status_code=201)
    async def create_revision(project_id: str, payload: RevisionInput):
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        parent = None
        if payload.parent_id:
            parent = db.row(
                "SELECT * FROM revisions WHERE id=? AND project_id=?",
                (str(payload.parent_id), project_id),
            )
            if not parent or parent["script_hash"] != payload.expected_parent_hash:
                return api_error(409, "STALE_REVISION", "Parent revision changed")
        identifier = str(uuid.uuid4())
        script_hash = canonical_hash(payload.dialogue.model_dump())
        with db.transaction() as con:
            con.execute(
                "INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)",
                (
                    identifier,
                    project_id,
                    str(payload.parent_id) if payload.parent_id else None,
                    payload.dialogue.model_dump_json(),
                    script_hash,
                    "draft",
                    None,
                    None,
                    None,
                    None,
                    now(),
                ),
            )
            con.execute(
                "UPDATE projects SET updated_at=? WHERE id=?", (now(), project_id)
            )
        return decode_revision(
            db.row("SELECT * FROM revisions WHERE id=?", (identifier,))
        )

    @app.post("/api/v1/projects/{project_id}/revisions/{revision_id}/approve")
    async def approve_revision(
        project_id: str, revision_id: str, payload: ApproveInput
    ):
        row = (
            db.row(
                "SELECT * FROM revisions WHERE id=? AND project_id=?",
                (revision_id, project_id),
            )
            if valid_uuid(revision_id)
            else None
        )
        if not row:
            return api_error(404, "REVISION_NOT_FOUND", "Revision not found")
        if row["script_hash"] != payload.expected_hash:
            return api_error(
                409, "STALE_REVISION", "Revision hash differs from reviewed version"
            )
        latest = db.row(
            "SELECT id FROM revisions WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1",
            (project_id,),
        )
        if latest and latest["id"] != revision_id:
            return api_error(409, "STALE_REVISION", "A newer revision exists")
        with db.transaction() as con:
            con.execute(
                "UPDATE revisions SET status='approved',approved_at=COALESCE(approved_at,?) WHERE id=?",
                (now(), revision_id),
            )
        return decode_revision(
            db.row("SELECT * FROM revisions WHERE id=?", (revision_id,))
        )

    def queue_job(
        project_id: str,
        kind: str,
        revision_id: str | None,
        key: str,
        config_value: dict,
    ):
        existing = db.row(
            "SELECT * FROM jobs WHERE project_id=? AND kind=? AND idempotency_key=?",
            (project_id, kind, key),
        )
        if existing:
            if (
                existing["revision_id"] != revision_id
                or json.loads(existing["config_json"]) != config_value
            ):
                return api_error(
                    409, "IDEMPOTENCY_CONFLICT", "Key already used for different input"
                )
            return JSONResponse(status_code=202, content=decode_job(existing))
        if (
            db.row(
                "SELECT COUNT(*) AS n FROM jobs WHERE status IN ('queued','running','retry_wait')"
            )["n"]
            >= 20
        ):
            return api_error(
                429, "QUEUE_FULL", "Local worker queue is full", retryable=True
            )
        identifier = str(uuid.uuid4())
        with db.transaction() as con:
            con.execute(
                "INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    identifier,
                    project_id,
                    revision_id,
                    kind,
                    "queued",
                    "queued",
                    0,
                    0,
                    key,
                    json.dumps(config_value),
                    None,
                    None,
                    0,
                    None,
                    now(),
                    now(),
                ),
            )
            con.execute(
                "INSERT INTO events(job_id,event_type,message_code,created_at) VALUES(?,?,?,?)",
                (identifier, "queued", "JOB_QUEUED", now()),
            )
        return JSONResponse(
            status_code=202,
            content=decode_job(db.row("SELECT * FROM jobs WHERE id=?", (identifier,))),
        )

    @app.post("/api/v1/projects/{project_id}/outline-jobs")
    async def outline_job(project_id: str, payload: OutlineInput):
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        return queue_job(project_id, "outline", None, payload.idempotency_key, {})

    @app.post("/api/v1/projects/{project_id}/revisions/{revision_id}/refine-jobs")
    async def refine_job(project_id: str, revision_id: str, payload: RefineInput):
        revision = (
            db.row(
                "SELECT * FROM revisions WHERE id=? AND project_id=?",
                (revision_id, project_id),
            )
            if valid_uuid(revision_id)
            else None
        )
        if not revision or revision["script_hash"] != payload.expected_hash:
            return api_error(
                409, "STALE_REVISION", "Select the current revision and hash"
            )
        latest = db.row(
            "SELECT id FROM revisions WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1",
            (project_id,),
        )
        if latest and latest["id"] != revision_id:
            return api_error(409, "STALE_REVISION", "A newer revision exists")
        if payload.section >= len(json.loads(revision["dialogue_json"])["outline"]):
            return api_error(422, "INVALID_SECTION", "Section does not exist")
        return queue_job(
            project_id,
            "refine",
            revision_id,
            payload.idempotency_key,
            payload.model_dump(exclude={"idempotency_key"}),
        )

    @app.post("/api/v1/projects/{project_id}/render-jobs")
    async def render_job(project_id: str, payload: RenderInput):
        project = project_or_error(project_id)
        revision = db.row(
            "SELECT * FROM revisions WHERE id=? AND project_id=? AND status='approved'",
            (str(payload.revision_id), project_id),
        )
        if not project or not revision:
            return api_error(
                409,
                "APPROVED_REVISION_REQUIRED",
                "Approve a current script revision before rendering",
            )
        latest = db.row(
            "SELECT id FROM revisions WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT 1",
            (project_id,),
        )
        if latest and latest["id"] != str(payload.revision_id):
            return api_error(
                409, "STALE_REVISION", "Approve the latest revision before rendering"
            )
        digest = checkpoint_digest()
        if not digest:
            return api_error(
                503,
                "CHECKPOINT_MISSING",
                "Install the KittenTTS checkpoint in local VoiceStudio before rendering",
            )
        if not reviewed_digest(digest):
            return api_error(
                403,
                "LICENSE_REVIEW_REQUIRED",
                "Review VoiceStudio and KittenTTS terms in the local studio before rendering",
            )
        if not speech_installed(await local_get(cfg.speech_url + "/v1/models")):
            return api_error(
                503,
                "SPEECH_UNAVAILABLE",
                "Install the KittenTTS engine in local VoiceStudio",
            )
        available = await voices(cfg.speech_model)
        if isinstance(available, JSONResponse):
            return available
        ids = {v["id"] for v in available}
        if payload.host_voice_id not in ids or payload.guest_voice_id not in ids:
            return api_error(
                422,
                "VOICE_UNAVAILABLE",
                "Select voice IDs returned by local VoiceStudio",
            )
        data = payload.model_dump(mode="json")
        data["revision_hash"] = revision["script_hash"]
        data["speech_model"] = cfg.speech_model
        data["checkpoint_sha256"] = digest.lower()
        with db.transaction() as con:
            con.execute(
                "INSERT OR IGNORE INTO model_records(id,provider,checkpoint,digest,license,accepted_at,runtime_version,device) VALUES(?,?,?,?,?,?,?,?)",
                (
                    str(uuid.uuid4()),
                    "voicestudio",
                    "KittenML/kitten-tts-mini-0.8",
                    digest.lower(),
                    "Apache-2.0",
                    now(),
                    None,
                    "cpu",
                ),
            )
        return queue_job(
            project_id,
            "render",
            str(payload.revision_id),
            payload.idempotency_key,
            data,
        )

    @app.get("/api/v1/jobs/{job_id}")
    async def get_job(job_id: str):
        row = (
            db.row("SELECT * FROM jobs WHERE id=?", (job_id,))
            if valid_uuid(job_id)
            else None
        )
        if not row:
            return api_error(404, "JOB_NOT_FOUND", "Job not found")
        value = decode_job(row)
        value["events"] = db.rows(
            "SELECT id,event_type,message_code,created_at FROM events WHERE job_id=? ORDER BY id",
            (job_id,),
        )
        value["artifacts"] = []
        for artifact in db.rows(
            "SELECT * FROM artifacts WHERE job_id=? AND status='complete'",
            (job_id,),
        ):
            record = {
                key: artifact[key]
                for key in ("id", "kind", "sha256", "content_type", "frames")
            }
            artifact_path = Path(artifact["path"])
            record["size_bytes"] = (
                artifact_path.stat().st_size
                if artifact_path.is_file() and not artifact_path.is_symlink()
                else None
            )
            value["artifacts"].append(record)
        return value

    @app.get("/api/v1/projects/{project_id}/jobs")
    async def list_project_jobs(project_id: str):
        if not project_or_error(project_id):
            return api_error(404, "PROJECT_NOT_FOUND", "Project not found")
        return [
            decode_job(r)
            for r in db.rows(
                "SELECT * FROM jobs WHERE project_id=? ORDER BY created_at DESC LIMIT 30",
                (project_id,),
            )
        ]

    @app.post("/api/v1/jobs/{job_id}/cancel")
    async def cancel_job(job_id: str):
        row = (
            db.row("SELECT * FROM jobs WHERE id=?", (job_id,))
            if valid_uuid(job_id)
            else None
        )
        if not row:
            return api_error(404, "JOB_NOT_FOUND", "Job not found")
        if row["status"] in {"completed", "failed", "cancelled"}:
            return decode_job(row)
        with db.transaction() as con:
            con.execute(
                "UPDATE jobs SET cancel_requested=1,status=CASE WHEN status IN ('queued','retry_wait') THEN 'cancelled' ELSE status END,updated_at=? WHERE id=?",
                (now(), job_id),
            )
        return decode_job(db.row("SELECT * FROM jobs WHERE id=?", (job_id,)))

    @app.post("/api/v1/jobs/{job_id}/retry")
    async def retry_job(job_id: str):
        row = (
            db.row("SELECT * FROM jobs WHERE id=?", (job_id,))
            if valid_uuid(job_id)
            else None
        )
        if not row:
            return api_error(404, "JOB_NOT_FOUND", "Job not found")
        if row["status"] not in {"failed", "cancelled", "interrupted"}:
            return api_error(409, "NOT_RETRYABLE", "Job is not in a retryable state")
        return queue_job(
            row["project_id"],
            row["kind"],
            row["revision_id"],
            str(uuid.uuid4()),
            json.loads(row["config_json"]),
        )

    @app.get("/api/v1/projects/{project_id}/artifacts/{artifact_id}")
    async def download_artifact(project_id: str, artifact_id: str):
        if not valid_uuid(project_id) or not valid_uuid(artifact_id):
            return api_error(404, "ARTIFACT_NOT_FOUND", "Artifact not found")
        row = db.row(
            "SELECT * FROM artifacts WHERE id=? AND project_id=? AND status='complete'",
            (artifact_id, project_id),
        )
        if not row or not project_or_error(project_id):
            return api_error(404, "ARTIFACT_NOT_FOUND", "Artifact not found")
        path = Path(row["path"]).resolve()
        root = (cfg.data_dir / "projects" / project_id).resolve()
        if not path.is_relative_to(root) or not path.is_file() or path.is_symlink():
            return api_error(404, "ARTIFACT_NOT_FOUND", "Artifact missing or unsafe")
        if sha256(path) != row["sha256"]:
            return api_error(
                409, "ARTIFACT_CORRUPT", "Artifact hash does not match its manifest"
            )
        return FileResponse(
            path,
            media_type=row["content_type"],
            filename=path.name,
            content_disposition_type="inline"
            if row["kind"] in {"wav", "mp3"}
            else "attachment",
        )

    return app


app = create_app()
