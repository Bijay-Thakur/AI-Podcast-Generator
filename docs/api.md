# VoxGen Local API v1

The interactive OpenAPI schema is at `http://127.0.0.1:8000/api/v1/docs`; the JSON schema is at `/api/v1/openapi.json`. `scripts/export_openapi.py` saves a schema snapshot; `npm.cmd run api:types` generates `lib/generatedApi.ts`. The frontend imports generated request body types.

All state-changing requests require `X-VoxGen-Local: 1` and are limited to 2 MB. Only loopback Host and known local Origin values are accepted. This header and browser origin policy protect the local UI from simple cross-site requests; they are not authentication for public deployment. Errors are `{error:{code,message,retryable,request_id}}`. IDs are UUIDs, never paths.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health/live` | API liveness |
| GET | `/api/v1/health/ready` | Local Ollama, speech, FFmpeg, worker heartbeat, disk and review readiness |
| GET/POST | `/api/v1/speech-review` | Read the exact installed KittenTTS checkpoint digest; record an explicit personal-use review for that digest |
| GET | `/api/v1/models` | Allowlisted model availability, installed Ollama digest/size/quantization, speech checkpoint digest |
| GET | `/api/v1/voices?model_id=kittentts` | Installed VoiceStudio voice IDs |
| POST | `/api/v1/voice-preview` | Return a bounded local WAV sample for an offered voice after exact-checkpoint personal-use review |
| POST/GET | `/api/v1/projects` | Create and list local projects |
| GET/PATCH/DELETE | `/api/v1/projects/{id}` | Read/update/soft-delete (`confirm=true`) |
| GET/POST | `/api/v1/projects/{id}/revisions` | Revision history and immutable save |
| POST | `/api/v1/projects/{id}/revisions/{revision_id}/approve` | Approve current hash |
| POST | `/api/v1/projects/{id}/revisions/{revision_id}/refine-jobs` | Queue section revision |
| POST | `/api/v1/projects/{id}/outline-jobs` | Queue outline and draft |
| POST | `/api/v1/projects/{id}/render-jobs` | Queue approved revision for local speech |
| GET | `/api/v1/projects/{id}/jobs` | Project job history |
| GET | `/api/v1/jobs/{id}` | Status, stage, events and published artifact IDs |
| POST | `/api/v1/jobs/{id}/cancel` or `/retry` | Cooperative cancellation or new attempt |
| GET | `/api/v1/projects/{id}/artifacts/{artifact_id}` | Download verified WAV, MP3, manifest, transcript |

Long operations return HTTP 202 and a job ID. The worker is a separate process. Poll status every 1–2 seconds. A render job pins an approved script hash, engine, voice IDs, pause and checkpoint SHA256. The review POST requires `acknowledged: true`, `intended_use: "personal"`, and the current digest from the review GET; a changed checkpoint invalidates the record. This acknowledgement does not confer model or voice rights. Artifact endpoints return complete binary files; no audio is encoded in JSON. Audio files use inline disposition and support HTTP Range for playback; export links request downloads. WAV timeline sample indices use the canonical 24 kHz PCM master. MP3 seek can differ slightly because of encoder padding.

No general URL fetcher or arbitrary file path endpoint exists. Do not bind this API beyond loopback without authentication, TLS and an additional security review.
