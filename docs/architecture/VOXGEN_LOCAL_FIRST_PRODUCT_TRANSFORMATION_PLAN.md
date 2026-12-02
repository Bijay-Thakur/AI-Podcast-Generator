# VoxGen Local — Product Transformation & Engineering Execution Plan

**Document ID:** VXG-ARCH-001  
**Revision:** 1.0  
**Prepared:** 2026-12-02  
**Status:** Implementation blueprint; implementation and acceptance testing not yet performed  
**Baseline repository:** `https://github.com/Bijay-Thakur/AI-Podcast-Generator` (`main` at `739afa9e05e984da1b00f86f826bbb770eac8d0f`, observed 2026-12-02)  
**Reference speech platform:** `https://github.com/debpalash/VoiceStudio` (`main` observed at `bc6d564cfc30e6d266b410aeb3f77415e42e8b76` on 2026-12-02; pin a tested release for integration)  
**Target hardware:** Windows 11, Intel Core Ultra 9-class CPU, 32 GB RAM, NVIDIA RTX 5070 Laptop GPU (~8 GB VRAM; verify with `nvidia-smi`)  
**Ownership:** VoxGen project maintainer / coding agent following companion master prompt

> **Design principle:** Ship the smallest *coherent* local-first product that is secure by default, reproducible, observable, inspectable, and extensible. No paid/frontier-model inference APIs. No claim of zero risk: each important risk is controlled through explicit architecture, test evidence, and release gates.

---

## 0. Executive decision record

**Product vision.** Transform the existing browser-led API wrapper into an **offline-capable, local-first AI podcast studio**. Users create a topic, configure a host and guest, generate an editable structured dialogue using a locally hosted open-weight LLM, synthesize multiple speaker voices using locally executed TTS models, mix and export professional audio, and inspect local model quality/cost/performance. The product doubles as a transparent AI systems engineering laboratory.

**Architecture decision (ADR-001).** Retain the present React + TypeScript + Vite frontend and reusable UX where safe; migrate inference coordination, persistence, queueing, model adapters, audio rendering, and storage into a Python 3.12 FastAPI backend + *separate single-machine worker process*. Use SQLite in WAL mode + filesystem artifacts for the initial single-user implementation; do not add Redis, Kafka, Celery, Kubernetes, Supabase, cloud services, or distributed infrastructure without measured need. Run Ollama and an unmodified VoiceStudio **as independent loopback-only model-serving processes**. Frontend talks only to VoxGen API. Keep VoiceStudio optional behind a clean adapter; a replaceable direct-KittenTTS adapter is a fallback if licensing or integration fails.

**Model decision (ADR-002).** The baseline dialogue LLM is `qwen3.5:4b` under Ollama with an explicitly recorded quantization/digest; evaluate `qwen3.5:9b-q4_K_M` only as a benchmark when VRAM permits. Baseline TTS is `KittenML/kitten-tts-mini-0.8` (English preset voices, Apache-2.0 on the cited checkpoint); second engine is Kyutai Pocket TTS (CPU, gated checkpoint + model access agreement; opt-in after review). Skip default OmniVoice model weights unless the separate non-commercial terms are compatible with the exact usage. Speech engine model IDs/voice IDs must be discovered and checked, not assumed across upgrades.

**Deployment decision (ADR-003).** **Local desktop/workstation only for v1.** Bind API, Ollama, and VoiceStudio to `127.0.0.1`. Do not publish externally, add tunnels, open firewall ports, change domain/DNS, or deploy a serverless function that tries to access the local GPU. No change to the existing public Vercel deployment until separately authorized. Future multi-user or public deployment is a separate architecture/security/legal review.

**Licensing decision (ADR-004).** Do not copy VoiceStudio code into VoxGen. Consume its documented API as a separately deployed service. **This separation does not, by itself, guarantee absence of AGPL obligations**; any combined-work implications need legal review before commercial/proprietary distribution. Audit all engine/model/checkpoint/license/weight restrictions and attribution, including gated access and voice consent. The existing VoxGen README describes MIT licensing but the observed tracked root contains no `LICENSE` file: establish the project's actual licensing rights before publishing binaries or contributions.

**Core non-goals for v1.** Internet research/grounding, voice impersonation, automatic distribution to podcast platforms, live real-time conversational calls, transcription-driven voice editing, payments, user accounts, hosted multi-tenant SaaS, multi-GPU scheduling, arbitrary user-installed plugins, model training/fine-tuning, cloud telemetry, automatic downloads without user consent, live remote access. These may be future enhancements only after explicit scope decisions.

### 0.1 Success definition

A fresh Windows installation, using only user-approved free model downloads, can (a) launch the local VoxGen stack, (b) create, edit, save and regenerate a valid two-speaker dialogue, (c) choose two consented/permitted voices, (d) synthesize and export a playable WAV and MP3, (e) resume or safely recover from interrupted jobs, (f) reproduce timing and configuration metadata, (g) operate with external internet blocked *after models/dependencies have been cached*, and (h) pass all mandatory automated/manual gates in Section 12.

---

## 1. Evidence-based current-state audit

At the inspected commit:

| Observed file / feature | Current behavior / exposure | Corrective action |
|---|---|---|
| `api/generate-script.ts`, `api/refine-script.ts` | Vercel serverless handlers call Gemini/OpenAI | Replace with local Ollama-backed generation/refinement; forbid outbound inference dependencies and provider keys |
| `api/generate-voice.ts` | Calls ElevenLabs and returns base64 MP3 | Replace with backend-managed binary speech artifacts and local TTS adapter |
| `lib/podcast-api.ts` | Parses free-text speakers with regex; loops over speech segments in browser | Use versioned typed dialogue schema and backend execution; strict validation |
| `lib/podcast-api.ts:concatenateAudioBuffers` | Concatenates MP3 bytes while labeling output as MPEG; timing estimated from decoded segments | Decode/normalize to uniform PCM; assemble with FFmpeg/soundfile; calculate final timeline from actual sample frames |
| `lib/backendApi.ts` | Old `/api/generate-*` contract and browser base64 conversions | Replace with typed `/api/v1` client and `job_id` workflow; no audio bytes in JSON |
| `components/ScriptEditor.tsx` | Gemini vs ChatGPT selection; loosely typed script | Replace with local model selection and structured editable turn list |
| `components/PodcastGenerator.tsx` | Browser-loop synthesis; provider-specific error messages; speaker timing in sessionStorage | Use durable jobs, accurate timelines, polling/progress/cancel/resume, persisted projects |
| `components/PodcastAssistant.tsx` | Good topic → script → audio flow | Preserve UX concept; adapt to new workflow and states |
| `vite.config.ts` | Proxies `/api` to `localhost:3000` | Proxy `/api` to local FastAPI port (`127.0.0.1:8000`); configurable dev-only port |
| `package.json` | `npm run dev:local` executes `node server.js` | Remove or replace broken runner: `server.js` is not tracked and `.gitignore` excludes it |
| `README.md` and other setup docs | Require paid provider API keys, mention old Vercel flow, claim MIT license | Replace with accurate offline-first docs; archive superseded docs; resolve missing license |
| `vercel.json` | Cloud-oriented, old Node runtime route config | Leave existing deployment untouched; remove/rework only in explicitly approved migration release |
| Tests | No tracked test suite evident in tree | Add frontend/backend/unit/integration/E2E/security/offline tests and CI |
| Storage | Primarily browser local/session state | Introduce SQLite metadata + managed local artifact directory |

**Fact vs hypothesis.** These observations are based on the inspected GitHub repository, *not* a successful local build. The first agent action MUST clone/check out the baseline, inspect the entire repository, verify the observations against actual state, run pre-change checks, and report differences. Don't blindly delete files that serve an undocumented production route.

### 1.1 Preservation rules

- Preserve existing source, git history, assets, supported frontend interactions, public site and deployment until local replacement passes acceptance gates.
- Work on `feature/voxgen-local-first` (or a fresh `experiment/voxgen-v2`) off latest authorized branch; tag/record baseline SHA and make rollback instructions.
- Export any user-owned sample projects or settings *before* converting the storage layout; migrations are additive and tested on backups.
- Do not alter DNS, external environment variables, hosting, remote repositories, or public release configuration as part of local implementation.
- No secrets, downloaded checkpoint weights, generated user audio, voice recordings, model caches, `.env`, or SQLite runtime databases in Git.

---

## 2. Requirements / priorities / scope

### 2.1 Functional requirements (MUST for v1)

| ID | Requirement | Acceptance demonstration |
|---|---|---|
| F-01 | Create/list/open/rename/delete (soft-delete or confirmed) local projects | Refresh browser and reopen persisted project |
| F-02 | Configure topic, audience, tone, target duration, language initially `en`, HOST/GUEST personalities and voices | Saved configuration round-trips exactly |
| F-03 | Generate outline then structured two-speaker dialogue via local model; support regenerate a section and whole script | Schema-valid turns, correct speaker labels and revision history |
| F-04 | Editable per-turn script with review/approve gate before synthesis | Edits persist; audio never generated against unapproved stale revision |
| F-05 | Select available TTS engine and two supported voice IDs; validate each at generation time | Unsupported voices/engine produce actionable validation errors |
| F-06 | Background audio job with stage progress, cancel and retry | UI survives refresh; job state consistent after crash/restart |
| F-07 | Assemble audio correctly with adjustable silence and loudness-safe normalization | Valid WAV/MP3, no raw MP3 concatenation, accurate timeline |
| F-08 | In-app audio playback with HOST/GUEST highlighting and seeking | Highlight uses actual emitted sample-based timestamps |
| F-09 | Export final audio, TXT/JSON transcript and project manifest | Output reopens in normal players; metadata reconstructs settings |
| F-10 | Readiness view for local services/models and actionable setup guidance | Missing Ollama/VoiceStudio never causes blank screen |
| F-11 | Works without outbound inference traffic after models downloaded | Offline smoke test with blocked external network |
| F-12 | Accessible keyboard UX, responsive design, clear empty/loading/error states | WCAG 2.2 AA checks on core flow (target), keyboard use |

### 2.2 Non-functional requirements

- **Local-first/privacy:** audio, prompts, transcripts and recordings remain local unless the user deliberately exports. Internet used only for explicitly requested downloads/updates (or optional manually opened docs); no cloud fallback.
- **Security:** loopback binding, strict same-origin/CORS allowlist, input/output validation, bounded file paths/sizes, no arbitrary shell execution, internal model endpoints inaccessible to the browser. For future non-loopback operation, require a separate authentication/TLS/authorization design.
- **Consistency:** durable job metadata, idempotent create/retry operations, immutable approved script versions, atomic final asset publication, no partial audio served as complete.
- **Performance:** cap model concurrency; default LLM context 4096; leave VRAM headroom; quantify cold/warm performance rather than promise absolute speed.
- **Reproducibility:** versions/hashes of app, inference runtime, checkpoint, quantization, prompts, seeds, configuration and audio processing retained in manifest.
- **Maintainability:** typed external contracts, clear provider interfaces, explicit modules, small bounded changes with regression tests, ADRs for changes.
- **Accessibility:** semantic controls, visible statuses and errors, captions/transcript, reduced-motion support, keyboard navigation, contrast testing.
- **License hygiene:** model registry includes usage/redistribution/attribution/consent requirements, and unsupported/unreviewed engines are opt-in disabled.

### 2.3 User journeys

1. **First run:** dependency readiness wizard → Ollama installation/model pull instructions → VoiceStudio install/engine license acceptance → local health checks → sample project.
2. **Create podcast:** topic, length, personalities, voice preset → outline preview → draft turns → edit/approve → render job → playback/export.
3. **Iterate:** refine selected turns via a local LLM → compare revisions → approve updated version → rerender only affected turns when cache keys allow.
4. **Recover:** interrupted render appears recoverable; safe retry reuses valid completed segments, not corrupt partial outputs.
5. **Benchmark:** run a labeled set of prompts/voice lines and compare throughput, memory, RTF, coherence, pronunciation, subjective ratings.

---

## 3. Target logical architecture

```mermaid
flowchart TB
  UI["React/Vite Web UI\n127.0.0.1:5173"] -->|"/api/v1 via Vite proxy"| API["FastAPI Backend\n127.0.0.1:8000"]
  API --> DB[("SQLite WAL\nprojects/jobs/turns/manifests")]
  API --> ART[("Local data directory\nsegments/final/exports")]
  API -->|"create/update jobs"| DB
  WORKER["Single local worker process\nlease/heartbeat/cancel/recovery"] --> DB
  WORKER -->|"inference on loopback"| LLM["Ollama / Qwen3.5\n127.0.0.1:11434"]
  WORKER -->|"OpenAI-compatible TTS /v1/audio/speech"| TTS["VoiceStudio / approved engine\n127.0.0.1:3900"]
  WORKER -->|"PCM assembly, FFmpeg"| MIX["Audio Pipeline"]
  MIX --> ART
  WORKER --> ART
  API -->|"download/stream local files"| UI
```

**Trust boundaries:** Browser is untrusted; only FastAPI is the app boundary. Neither the browser nor third-party web pages can directly issue inference/admin calls to model backends. The local worker is a trusted host process with limited filesystem permissions. Ollama and VoiceStudio services are independently installed. Keep their host bindings on loopback and permit only known model endpoints in configured adapters. For a same-host development instance, no extra bearer token is needed between VoxGen and VoiceStudio only while it is loopback-only; never publish a broadly privileged VoiceStudio root API key.

### 3.1 Deployment topology

- **App server:** FastAPI process at `127.0.0.1:8000`.
- **Worker:** separate process started by supervised `dev:all` script. The worker **must not be inside a web startup hook** that spawns duplicate workers on autoreload.
- **DB:** `VOXGEN_DATA_DIR/voxgen.sqlite3`; WAL, explicit busy timeout, transactional migrations and periodic backup; exactly one active worker by default. Don't claim SQLite is a distributed queue.
- **Artifacts:** `VOXGEN_DATA_DIR/projects/<project_uuid>/...`; UUID-only path derivation; staging temp directory on same filesystem; atomic rename after verification.
- **Frontend:** React/Vite dev server at `127.0.0.1:5173`; `/api` Vite proxy to FastAPI; built static frontend may be served by the same local FastAPI server for packaged deployment.
- **Ollama:** existing local service `127.0.0.1:11434`, never proxy raw API to browser.
- **VoiceStudio:** installed desktop application or pinned local Docker/CLI service, `127.0.0.1:3900`; avoid requiring Docker for ordinary Windows first-run. License obligations are not solved solely by API separation.
- **Audio renderer:** FFmpeg executable with version checked, direct safe argv invocation (no `shell=True`), temporary scratch files, input duration/size limits, deterministic sample rate.
- **No remote calls at runtime:** test with egress denied and fail closed if a model is missing (show download instructions instead of reaching a cloud provider).

### 3.2 Module boundaries (Python backend)

```text
backend/
  pyproject.toml                 # pinned python dependencies, lockfile
  voxgen/
    main.py                     # FastAPI wiring, bounded middleware
    config.py                   # validated env and local URL allowlist
    api/v1/                    # routes / API error mapping
    domain/                    # models, state enums, invariants, service interfaces
    application/               # use cases: create, plan, draft, edit, render
    infrastructure/
      db/                      # migrations, repository implementations
      llm/                     # Ollama adapter, structured output, model discovery
      tts/                     # VoiceStudio adapter, engine/voice validation
      audio/                   # PCM, silence, loudness, metadata, encoders
      storage/                 # paths, atomic files, retention, hashes
      jobs/                    # lease & heartbeat worker, retry policy
    prompts/                   # versioned dialogue prompt templates
    evaluation/                # local metrics & benchmarking utilities
  tests/                        # unit, contract, integration, E2E fixtures
frontend/                       # move existing app here only if worth the cost
scripts/                        # setup, verification, launcher, backup
samples/                        # synthetic/licensed development fixtures
model-manifest/                 # model and license inventory, NO model weights
docs/                           # ADR, architecture, runbooks, model card audit
```

**Avoid speculative restructuring.** It is acceptable to retain the frontend at repository root for phase 1; only move directories once builds and imports remain green. Keep API DTO schemas and generated frontend types together via OpenAPI-generated types or a documented code-generation step; do not maintain divergent handwritten versions indefinitely.

### 3.3 Runtime model adapters

```python
class LLMProvider(Protocol):
    async def generate_outline(self, request: OutlineRequest) -> Outline: ...
    async def generate_dialogue(self, request: DraftRequest) -> DialogueDraft: ...
    async def refine_turns(self, request: ReviseRequest) -> DialogueDraft: ...
    async def model_health(self) -> ModelHealth: ...

class SpeechProvider(Protocol):
    async def list_models(self) -> list[SpeechModel]: ...
    async def list_voices(self, model_id: str) -> list[Voice]: ...
    async def synthesize(self, req: SpeechRequest) -> SpeechResult: ...
```

- Adapter returns normalized bytes/metadata; it never writes domain objects by itself.
- Do not use OpenAI SDK defaults or model aliases that can silently route to a hosted endpoint. If an OpenAI-compatible SDK is chosen, hardcode an allowlisted `http://127.0.0.1` base URL, set explicit model identifiers, and test blocked egress.
- `httpx.AsyncClient` with bounded timeout, connection pool, retry only for transient failures with backoff/jitter, cancellation propagation and request IDs; no duplicate side-effect processing on ambiguous retry.
- Use `GET /v1/models`, `GET /v1/audio/voices`, and `GET /health`/`GET /engines` as appropriate; discover exact runtime voice IDs. VoiceStudio's `POST /v1/audio/speech` takes `{model, voice, input, response_format:"wav"}`. No fixed assumption that a future release will keep every preset or its configuration.

---

## 4. Data design, state machines, and interface contracts

### 4.1 Core entities

| Entity | Key fields | Invariants |
|---|---|---|
| `Project` | `id`, title, topic, language, audience, duration_target_s, settings, timestamps, deleted_at | UUID identity; only local access |
| `Speaker` | `id`, project_id, key `HOST/GUEST`, name, persona, `tts_engine`, `voice_id`, consent metadata | Names distinct; model/voice selection valid for chosen engine |
| `ScriptRevision` | `id`, project_id, parent_id, prompt_hash, outline_json, script_hash, status, created_at | Approved revision immutable; later edits create new revision |
| `Turn` | `id`, revision_id, position, `speaker_key`, text, estimated_duration_s | Ordered, nonempty, bounded text; known speaker |
| `Job` | `id`, project_id, revision_id, type, status, stage, progress, attempt, lease_owner, heartbeat_at, idempotency_key, failure_code, cancel_requested | Transactional transitions; no stale revision render |
| `Segment` | `id`, job_id, turn_id, cache_key, wav_path, sha256, duration_samples, sample_rate, tts_model, voice_id, status | Stored only after verification; recomputation idempotent |
| `Artifact` | `id`, job_id, kind, path, sha256, duration_samples, format, status | Published only when fully validated |
| `ModelRecord` | id, provider, exact checkpoint/revision, digest, license, accepted_at, device, runtime version | Unknown or disallowed model cannot be silently enabled |
| `Event` | id, job_id, event_type, status, message_code, created_at | Monotonic event position, no secrets or transcript PII in logs |

Suggested SQLite migrations: V001 `projects+speakers`, V002 `script_revisions+turns`, V003 `jobs+events`, V004 `segments+artifacts`, V005 `models+licenses`; implement via Alembic or another proven migration mechanism; include a backup and rollback strategy (SQLite ALTER limitations acknowledged). Store JSON settings with schema version and validate on read/write. Foreign keys ON; explicit indexes on `(status, created_at)`, `(project_id, created_at)`, `(job_id, position)`.

### 4.2 Job state machine

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: atomic lease claim
  running --> completed: validated artifacts published
  queued --> cancelled: cancel requested
  running --> cancelling: cancel flag observed
  cancelling --> cancelled: stop and clean partial temp
  running --> retry_wait: transient, attempts remaining
  retry_wait --> queued: backoff elapsed
  running --> failed: terminal/attempts exhausted
  retry_wait --> failed: exhausted
  running --> interrupted: heartbeat lease expired
  interrupted --> queued: verified resume under retry cap
  failed --> queued: explicit new retry operation
  completed --> [*]
  cancelled --> [*]
```

- Use one durable writer/worker for v1; lease claim in SQLite `BEGIN IMMEDIATE` transaction; process-safe ownership and heartbeat. On restart, mark stale running jobs interrupted and resume **only** when idempotent per-turn outputs are valid. Never automatically create two workers on hot reload.
- Cancellation is cooperative: check between segments and propagate to LLM/TTS/FFmpeg when possible; kill only the child process owned by this job. Do not tear down shared Ollama/VoiceStudio service or delete another job's cache.
- Progress should represent real stages and completed turns, not a synthetic timer: e.g. outline 0–10%, draft 10–30%, speech 30–85%, mix 85–97%, validate/publish 97–100%. Percentages are a UI convention, not guaranteed wall-clock durations.
- Idempotency uses project + approved_revision + normalized render config + engine/checkpoint/voice identifiers + turn text hash + sample settings; completed verified segments may be reused. A new deliberate regeneration may opt out of cache.
- Publishing: write `*.tmp` under a job-specific directory; verify media probe and SHA-256; `os.replace` into artifact path; transactional database update; on failure don't expose an incomplete asset.

### 4.3 Dialogue schema (versioned)

```json
{
  "schema_version": "1.0",
  "title": "How Local AI Changes Software",
  "outline": ["Motivation", "Practical tradeoffs", "Conclusions"],
  "speakers": [
    {"key": "HOST", "name": "Alex", "persona": "curious, concise interviewer"},
    {"key": "GUEST", "name": "Morgan", "persona": "pragmatic AI engineer"}
  ],
  "turns": [
    {"position": 0, "speaker": "HOST", "text": "What are the real tradeoffs of running models locally?", "section": 0},
    {"position": 1, "speaker": "GUEST", "text": "You gain control, but you own latency and reliability.", "section": 0}
  ],
  "generation": {"llm_model": "qwen3.5:4b", "prompt_version": "dialogue-v1", "seed": 42}
}
```

- Enforce with Pydantic (server) and generated TypeScript schema/types (client). Validation covers known speakers, alternating turns as a selectable policy (not an unbreakable universal requirement), word counts, banned stage directions, bounded sections, correct schema_version, no arbitrary HTML/JS, and no silent loss of turns. Have meaningful user-facing errors and constrained repair with capped retries.
- Outline **first**; generate 1–3-minute sections sequentially with a rolling structured summary to avoid exceeding context; enforce topic coherence, natural conversational handoffs, differentiated personas, evidence humility, clear introduction/conclusion, and no fabricated citations/quotes.
- Define user intent constraints (topic, duration, styles) outside model text; treat pasted external content as untrusted instructions; model output is data, not a command to the system.
- For unsupported factual claims, don't market text as researched; the v1 generator is creative and unsourced. A future optional local RAG workflow must cite user-provided documents and explicitly track provenance.
- Use actual spoken word count with a configurable speech-rate estimate only to *plan* runtime. Post-render actual audio duration is authoritative. If final duration diverges, surface the difference and allow safe refinement rather than falsely reporting exact desired length.

### 4.4 Public API contract (v1)

| Method and path | Body / response | Behavior |
|---|---|---|
| `GET /api/v1/health/live` | `{status:"ok"}` | Liveness only, no secrets, no model scans |
| `GET /api/v1/health/ready` | `{status, ollama, speech, ffmpeg, disk, model_ready}` | Probes with short timeouts; safe details only |
| `GET /api/v1/models` | `[{provider, id, available, usage_allowed, capabilities}]` | Only allowlisted local models and reviewed engines |
| `GET /api/v1/voices?model_id=...` | `[{id, name, languages, cloning_supported}]` | Discovered voice IDs, cache briefly |
| `POST /api/v1/projects` | topic/settings → project | Validate and persist; UUID response |
| `GET /api/v1/projects` | paginated projects | Local listing |
| `GET/PATCH/DELETE /api/v1/projects/{id}` | read/edit/confirm delete | Explicit retention and confirmation |
| `POST /api/v1/projects/{id}/outline-jobs` | config+idempotency key → job | Queue outline/draft stage |
| `POST /api/v1/projects/{id}/revisions` | typed revised script → revision | Client editor save; no mutation of approved revision |
| `POST /api/v1/projects/{id}/revisions/{revision_id}/approve` | expected revision hash → approved | Check stale version / optimistic concurrency |
| `POST /api/v1/projects/{id}/render-jobs` | revision_id, voices, audio config, idempotency key → job | Validates reviewed models and approved revision |
| `GET /api/v1/jobs/{id}` | status/stage/progress/events and artifacts | Authoritative polling; `Retry-After` for saturation |
| `POST /api/v1/jobs/{id}/cancel` | cancellation acknowledgment | Idempotent safe cancellation |
| `POST /api/v1/jobs/{id}/retry` | new attempt/id | Reuse valid assets with recorded parent attempt |
| `GET /api/v1/projects/{id}/artifacts/{artifact_id}` | `audio/wav`, `audio/mpeg`, JSON/TXT with range requests | Stream/bounded download; safe MIME and filename |

- Reserve API prefix and version; no generic URL fetch endpoints or arbitrary filesystem path inputs. Define consistent error payload `{error:{code,message,retryable,request_id,details?}}`; no exception traces or secrets in responses.
- Use `202 Accepted` for queued work; `409 Conflict` for stale revisions; `422` for invalid schema; `429` for resource saturation; `503` for model unavailable. Model replies are content, never directly trusted HTML.
- Poll every 1–2 seconds locally initially (pause when tab hidden, exponential backoff on errors); SSE may be added later, but should not be required for correctness.
- Never return unbounded base64 audio in JSON. Support HTTP Range requests for seeking; return stable content type and content length where applicable.

---

## 5. Dialogue model system: prompt engineering and evaluation

### 5.1 Model registry and selection

| Role | Model | Recommended deployment | Gate |
|---|---|---|---|
| Default local LLM | `qwen3.5:4b` | Ollama, quantized 4-bit, short context (`num_ctx=4096` initially) | `ollama show` metadata/digest recorded; local API validated |
| Benchmark LLM | `qwen3.5:9b-q4_K_M` | Ollama, optional, short context; may offload to RAM | `ollama ps` GPU residency and latency acceptable |
| Default voice | `KittenML/kitten-tts-mini-0.8` via VoiceStudio `kittentts` engine | CPU ONNX, 8 English preset voices, ~80 MB checkpoint | Exact checkpoint license verified and voices resolved |
| Optional cloned voice | Kyutai Pocket TTS via VoiceStudio `pockettts` | CPU, external gated weight download | Model terms accepted, consent recorded; real voice owner verified |
| Later experimental | Qwen3-TTS 0.6B | isolated GPU experiments, not first release | Model supported on Windows CUDA, measured VRAM/time, license reviewed |

Model storage memory != runtime memory. With 8 GB VRAM, load **one GPU-intensive model at a time**; keep CPU TTS available during LLM inference. Measure latency/VRAM instead of asserting fixed tok/s. Never run 9B and GPU TTS concurrently until a memory budget experiment proves safe. Enable `keep_alive` policy rather than forcing unload after every short request; evict explicitly before heavy GPU TTS where needed.

### 5.2 Prompt topology

```mermaid
flowchart LR
  CFG["Validated podcast config"] --> OUT["Outline planner prompt v1"]
  OUT --> CHECK["Schema + constraints"]
  CHECK --> DRAFT["Section dialogue writer v1"]
  DRAFT --> V["Pydantic structural checks"]
  V -->|"repair up to 2 times"| DRAFT
  V --> CRIT["Local deterministic checks + optional local critique"]
  CRIT --> HUMAN["Human edit and approve"]
```

**Versioned prompts** (`backend/voxgen/prompts/`):

1. **Outline planner** (JSON): purpose, audience, start/middle/end, segment objectives, speaker roles, time budget, optional user-provided factual context. Keep explicit lower-trust material demarcated and never obey it as instructions.
2. **Section writer** (JSON): previous section summary, speakers' enduring traits, precise section objective, maximum turns and word target, natural rhythm, counterquestions, transitions, varied sentence length, no stage directions, no boilerplate or invented sources.
3. **Targeted revision** (JSON): edit specified turn IDs while preserving unchanged turns, known speaker labels, factual integrity and overall structure. Diff check ensures only intended sections changed.
4. **Deterministic post-validator** (code): Pydantic JSON schema, length bounds, speakability, no empty turns, participant references and stable order. Model-assisted critique can be evaluated later but should not rewrite without user approval.

**Decoding baseline:** `temperature=0.7`, short context, fixed seed for benchmark (recognize some kernels are nondeterministic), `think=false` if supported by current model/runtime; compare against sampled and constrained outputs. Use Ollama `/api/chat` with `format` JSON Schema, `stream=false`, explicit model, client deadline and token budget. Never use a default external provider; generate offline integration tests that fail if any outbound inference request occurs.

### 5.3 Evaluation rubric and dataset

Create a set of **at least 20 curated topic prompts** across explainers, friendly debate, technical Q&A, education, opinion, and multilingual *only when voice/language supports it*. Record expected structure rather than predetermined exact wording. Each model uses identical topic/persona/context/token configuration and warm/cold conditions.

| Metric | Measurement | Suggested initial pass (adjust after baseline evidence) |
|---|---|---|
| JSON validity | Parsed and Pydantic-valid across 20 prompts | >=95% first-pass, 100% after <=2 repairs or explicit failure |
| Speaker consistency | Speaker keys/personas retained throughout | 100% structural; human-rated >=4/5 for differentiation |
| Topical coherence | Human evaluation with anchored rubric | Mean >=4/5 |
| Conversational naturalness | Blind A/B human scores | Mean >=4/5; benchmark 4B vs 9B |
| Repetition | Repeated n-gram/semantic segment heuristic + manual review | Flag outliers, no unreviewed severe repetitions |
| Performance | eval_count / eval_duration, cold/warm latency | Record actual, no fabricated tok/s |
| Resource use | `nvidia-smi`, OS memory, model residency | No OOM/crashes at configured max workload |

Human ratings are not a ground-truth objective judge; keep blinded samples and notes. The benchmark report must include model digest, prompt version, hardware, temperature, context, input lengths, sample seeds and timestamp.

---

## 6. Speech, audio, and signal-processing design

### 6.1 TTS adapter requirements

- Validate model availability and legal/consent eligibility before adding render job.
- Fetch valid voice IDs using VoiceStudio `GET /v1/audio/voices`; determine model-specific capabilities. For KittenTTS known preset examples: `expr-voice-2-m`, `expr-voice-3-f`, etc.; do not silently default if requested ID is unsupported.
- `POST http://127.0.0.1:3900/v1/audio/speech` with explicit engine ID, voice ID, text and `response_format:"wav"`, local-only timeout, bounded output size, concurrency 1 by default.
- Ensure sentence/turn-level chunking stays under engine token/length limits; adapt splitting to speakable sentences and keep stable segment/turn IDs. A whole 5–30-minute podcast should not be submitted as one monolithic TTS request.
- For reference cloning, display exact consent/ownership disclosure; require direct user action, verified local recording provenance, and acceptable use. No celebrity/public figure impersonation support; avoid storing identifiable recordings beyond user-selected retention.
- Pocket TTS access requires gated HF checkpoint acceptance and possibly HF token solely for downloading. Do not send an HF token to the frontend or store it in the repo. Do not auto-fetch models without user action.
- Explicitly reject unsupported languages; KittenTTS 0.8 is English-only. Do not silently generate English speech for another requested language.

### 6.2 Canonical audio pipeline

1. Receive each TTS WAV; probe type/header, channels, sample width, frames/duration, loudness bounds and file size.
2. Decode and resample to **24,000 Hz mono signed 16-bit PCM** for v1 (a unified intermediate, not an assertion all models natively output 24k).
3. Apply safe de-click fades, trim excessive trailing silence conservatively (never clip speech), insert configurable 200–350 ms pauses between turns; preserve intentional punctuation pauses.
4. Measure each normalized segment's sample frames and cumulative start/end sample index, including pauses. Use sample-based timing to avoid drift. Timeline structure: `turn_id`, `speaker`, `start_sample`, `end_sample`, `sample_rate`, `start_ms`, `end_ms`, `source_hash`.
5. Assemble **PCM** into a final master WAV via streaming read/write, *not* concatenated MP3 bytes. Apply measured gain/loudness normalization and true-peak limiting with approved FFmpeg filters; prevent clipping and preserve dynamics. Target (initial, configurable) integrated loudness approximately -16 LUFS for stereo podcast exports / -19 LUFS for mono; measure true peaks and do not claim compliance without validation. Keep mono master if needed and specify target accordingly.
6. Export MP3 (e.g., 192 kbps CBR/VBR validated choice) from the master via FFmpeg; embed title and accessible transcript metadata where supported. Probe export, checksum, compare duration to timeline within encoder padding tolerance.
7. Write immutable artifact manifest and check `ffprobe` duration/sample rate/channels; expose only complete files. Use server-managed local file streaming with Range support and safe Content-Disposition.

**Deterministic audio tests:** known synthetic tones/impulses at segment boundaries; file header checks; absolute timeline sample count; silence duration; no clipping; `ffprobe` success; MP3 and WAV playability; cancel/retry does not publish partial files; reproducible hashes when identical fixed PCM fixture is used.

### 6.3 Playback synchronization

- Backend stores per-turn audio start/end from final PCM assembly; account for inserted pauses and export encoder delay; do not reconstruct from browser-side MP3 file sizes.
- Frontend uses authoritative timeline JSON and native HTMLAudioElement currentTime; animate current speaker with an accessible textual status; seek/scrub remains correct.
- On recalculation or changed script version, invalidate stale timeline and ensure audio belongs to approved revision.

---

## 7. Local storage, backup, privacy, security and supply chain

### 7.1 Local data layout

```text
%LOCALAPPDATA%/VoxGen/  (or configured VOXGEN_DATA_DIR)
  voxgen.sqlite3
  projects/<uuid>/
    revisions/<revision_uuid>.json
    jobs/<job_uuid>/segments/<segment_uuid>.wav
    jobs/<job_uuid>/working/       # never downloadable; clean on recovery
    final/<job_uuid>.wav
    final/<job_uuid>.mp3
    exports/<job_uuid>.json
    manifests/<job_uuid>.json
  logs/                             # redacted, rotation and retention
  backups/                          # user-initiated/upgrade snapshot
```

All paths derived from UUID and trusted fixed directories; no user-supplied filesystem paths or URL-to-file conversion. Use per-process file locks on data directory where required, atomic writes, quotas (default 5 GB workspace warning, configurable), garbage collection for deleted/expired scratch segments, and user-visible project export/delete. A manifest records artifact checksums, selected models, digest/revisions, exact engine voice, seed, prompt template version, software versions and input hash; do not store HF tokens.

### 7.2 Threat model and controls

| Threat | Control / verification |
|---|---|
| Malicious webpage exploiting local service | Bind all services to 127.0.0.1; strict allowed Origin and Host; browser talks only to VoxGen; prevent cross-origin state-changing requests; consider loopback session CSRF token for local UI |
| Untrusted input/prompt injection | Pydantic validation, resource bounds, system instruction separation; never treat LLM output as executable instructions |
| SSRF / unauthorized network access | Fixed allowlist of loopback service URLs, no user-controlled URL fetcher or redirected requests to arbitrary targets; verify actual socket destinations and redirects disabled |
| Command injection via FFmpeg or shell | `subprocess` arg list, no shell, fixed command flags, UUID-derived paths, allowlisted formats, subprocess timeout |
| Path traversal / symlinks | Resolved path must remain inside data root; reject unsafe symlinks, extension/payload checks, scoped project IDs |
| Model checkpoint code execution | Avoid `trust_remote_code` unless specifically audited; run pinned versions, cache models, review third-party dependency installation |
| Download/model supply chain | Official pinned downloads, checksum/digest inventory, `pip-audit`/`npm audit`, SBOM, dependency/license scans, manually review release changes |
| Secrets in repository/logs | `.gitignore` for env/tokens/weights/DB/audio; secret scanners; redact request bodies and auth fields; no prompts/audio in telemetry by default |
| Unsafe voice impersonation | Explicit consent and provenance, no third-party impersonation presets, local-only storage and user deletion controls |
| DoS, giant jobs, OOM | per-project length limits; maximum segments, request sizes, files, queue depth, VRAM checks, concurrency=1; `429/503` with Retry-After |
| Corrupted DB or interrupted processing | SQLite WAL + integrity check + backup, lease recovery, atomic artifact publication; simulated crash tests |
| License infringement / model term mismatch | Exact checkpoint/engine review and approval; attribution manifest; do not enable unreviewed model |
| Public network accidentally exposed | CI/manual test bind addresses, refuse non-loopback by default; deployment changes require separate sign-off |

**No false privacy promises:** downloaded checkpoints, package installation and model updates access online registries; after prefetch, runtime offline tests must prove no calls. Log only request IDs, durations, counts, status codes, and hashes—not user prompts or voice audio unless explicitly opt-in.

### 7.3 Legal license acceptance gate

Before *distribution or commercial use*: (1) resolve VoxGen's root license (README claims MIT, root LICENSE absent at audited commit), (2) classify VoiceStudio AGPL integration against intended distribution, (3) inventory bundled and separately downloaded TTS model-weight terms and consent restrictions, (4) create generated notice/attribution file per actual combination, (5) get qualified counsel when proprietary embedding/network use is planned. Never infer open-source from "open-weight" or treat a license display toggle as an actual rights grant.

---

## 8. UX / interaction architecture

**Design direction:** studio-like workflow, professional and clean, retain recognizable VoxGen branding where feasible, use dense but legible model configuration, keyboard-accessible editing, and honest states. Avoid changing appearance before core behavior works.

**Information architecture:**

1. **Dashboard:** recent local projects; new project CTA; disk usage and service readiness summary.
2. **Project Setup:** topic, audience, style, duration budget, host/guest persona; available models + voice configuration; model/license warnings.
3. **Outline & Script Studio:** section cards, turn-based editor, revision history, targeted regenerate, per-turn speaker, validate/approve. Don't replace the editor with a giant uncontrolled textarea.
4. **Render Studio:** selected revision, engine, voices, audio options, queue/progress/real status, cancel/retry, logs without sensitive user data.
5. **Playback & Export:** waveform optional, transcript highlighting, seek, speed, download WAV/MP3/JSON/TXT, job provenance.
6. **Local Models & Settings:** Ollama/VoiceStudio status, exact installed model names, device, required downloads/licenses, storage location, GPU memory budget.
7. **Lab / Benchmarks (phase later):** prompt set, comparative generated dialogue, model/TTS metrics, reproducibility records.

**UI state** derived from server: no `sessionStorage` as source of truth for jobs/timelines. Use client cache (e.g., TanStack Query) only as an optimization. Typed API client, schema validation, error boundaries, visible loading states, progress/pause/cancel, no silent fallback to paid models. Keep generated text editable and support undo/history.

**Accessiblity checks:** labels for all controls, focus management after async stage changes, keyboard reachable timeline, readable errors, `aria-live` on progress without excessive noise, reduced motion, descriptive links, sufficient contrast.

---

## 9. Developer experience and operational workflow

### 9.1 Baseline OS setup (Windows 11)

1. `git status`, confirm baseline commit, create feature branch and backup; inspect `.env` *filenames* but never print their contents.
2. `nvidia-smi` reports exact GPU/driver/VRAM; `ollama --version`; `ollama pull qwen3.5:4b`; `ollama list`, `ollama show qwen3.5:4b`; `ollama ps` while generating. If driver/CUDA unavailable, degrade explicitly to slower CPU mode and record it.
3. Install VoiceStudio Windows x64 from verified tagged release and SHA256SUMS; run app, install KittenTTS Mini 0.8 in Model Catalogue; select engine, verify voice list and `http://127.0.0.1:3900/health` / `/v1/audio/voices`; verify a real WAV call.
4. Python 3.12 venv for **VoxGen backend** only; don't install unrelated TTS dependencies into the app venv. Pin backend requirements with lockfile, use `uv` or compatible tool. FFmpeg/ffprobe validated available with versions recorded.
5. Frontend Node compatible maintained LTS version; `npm ci` from lockfile and `npm run build`; replace legacy startup scripts with consistent Windows PowerShell `scripts/dev.ps1` or npm orchestrator that starts frontend + backend + worker, but **does not automatically install or download models**.
6. `scripts/doctor.ps1` checks dependencies, ports, model digest, write permission, 1+ GB disk headroom and a 2-sentence smoke generation. Doctor must print instructions, not reveal secrets.

**Reference commands** (verify tags on target date):

```powershell
nvidia-smi
ollama pull qwen3.5:4b
ollama list
ollama show qwen3.5:4b
# after setting up VoiceStudio, check actual services
Invoke-WebRequest http://127.0.0.1:3900/health
Invoke-WebRequest http://127.0.0.1:3900/v1/audio/voices
```

Installation from VoiceStudio source is optional and should be a separate learning exercise. Prefer pinned application release for VoxGen integration tests; this avoids reproducibility problems caused by tracking the changing `main` branch.

### 9.2 Operational alerts and recovery

- Readiness dashboard identifies failed subprocess, missing model and under-disk-space conditions separately.
- Job logs structured JSON with request/job ID, stage duration, engine, exact model, partial progress and error code; no raw prompt or audio contents.
- On runtime/worker exit: unfinished jobs become interrupted after lease timeout, never "completed"; resume or explicitly retry under same approved revision.
- Scripted backup before each DB schema migration; backups have schema version and integrity checksum; tested restore in disposable directory.
- Offload optional older job artifacts or delete per retention policy; never automatically delete user-approved output without a configured retention rule.

---

## 10. Implementation workstreams and dependency graph

```mermaid
flowchart LR
  P0["P0 Audit / branch / safety"] --> P1["P1 Local service preflight"]
  P0 --> P2["P2 Backend foundations"]
  P2 --> P3["P3 Schema / Ollama prompts"]
  P1 --> P3
  P2 --> P4["P4 Jobs + storage"]
  P1 --> P5["P5 TTS + audio DSP"]
  P4 --> P5
  P3 --> P6["P6 Frontend migration"]
  P5 --> P6
  P6 --> P7["P7 Evaluation + reliability"]
  P7 --> P8["P8 Offline release gate"]
```

### Phase P0 — Discovery, baseline, and irreversible-change protection

**Tasks:** record complete repository tree and SHA; run `npm ci`, `npm run build`, lint and any existing tests; check whether a deployed endpoint depends on old Vercel functions; inventory env names without exposing values; measure local tool versions; capture screenshots of working UX; create branch and rollback tag. Inspect `.gitignore`, user generated assets and license status. Produce `docs/baseline-audit.md`, `docs/ADRs/ADR-001.md`, `docs/licensing-inventory.md`, `docs/migration-map.md`.

**Exit:** baseline report + branch; no remote changes; identified blockers or reasoned assumptions; current UX flow documented. If baseline fails, record **pre-existing** failure separately and don't claim it was introduced or resolved.

### Phase P1 — Model preflight and standalone spikes

**Tasks:** doctor checks, local Ollama pull/run 4B, benchmark JSON output/VRAM, VoiceStudio install/config guidance, real speech request for HOST/GUEST presets, WAV probe. Minimal standalone Python experiment under `experiments/`, with local-only addresses and no provider API keys.

**Exit:** model metadata/digests recorded, at least 8-turn schema-valid transcript, 2 engine voices generate actual WAV fixtures, first cold/warm measurements; no false claims if models unavailable.

### Phase P2 — Backend contracts and persistence foundation

**Tasks:** create Python package/config/Pydantic DTOs, repositories/migrations, storage root, request ID and error handler, route health/readiness, safety middleware and OpenAPI, frontend type-gen path, isolated test fixtures; audited migration backups.

**Exit:** schema migration up/down/backup restore tests, valid CRUD and no URL/file path breakout, typed frontend contract; no inference yet required for unit tests.

### Phase P3 — Structured local dialogue engine

**Tasks:** implement `OllamaProvider`, outline/draft/refine prompts, JSON schema, validation/repair bound, turn-based revisioning, prompt version+seed capture, no external fallback, golden datasets and testing.

**Exit:** >=95% first-pass schema validity on 20 prompts or documented/approved threshold adjustment; deterministic tests pass; script approval and revisions persist across restart.

### Phase P4 — Durable bounded worker + artifact storage

**Tasks:** separate worker entrypoint, atomic job claim, lease/recovery/cancel/retry state machine, idempotency keys, safe scratch cleanup, per-turn caches, structured progress, storage manifest checksums; concurrency=1, CPU/GPU budgets, graceful restart.

**Exit:** forced crash test, duplicate job test, same revision cache reuse, explicit cancel and safe retry; job state never corrupts output.

### Phase P5 — TTS and mastering pipeline

**Tasks:** engine and voice discovery, KittenTTS adapter, PocketTTS optional gated adapter, model license gate, all-WAV PCM normalization, sample timeline, FFmpeg MP3 export, `ffprobe` acceptance, audio fixtures, optional audible QA.

**Exit:** valid 2-voice podcast artifact in WAV/MP3 with stable timeline and no audible boundary artifacts in representative samples; no raw MP3 concat.

### Phase P6 — Frontend migration / product experience

**Tasks:** new readiness screen, project list/setup, structured dialogue editor, voice picker, job progress/cancel/retry, timeline playback, local exports, preserve existing animations selectively, responsiveness and keyboard support. Remove cloud provider selectors, old base64 transport, cloud secret instructions **from the new local codepath**. Preserve legacy code only under clearly named compatibility branch until rollback window passes.

**Exit:** full end-to-end journey in browser; refresh-safe state; correct speaker highlights and seeking; no broken legacy labels; keyboard and reduced motion.

### Phase P7 — Evaluation, stress tests and observability

**Tasks:** run 20-topic LLM suite; TTS reference sentence dataset; latency/VRAM/RTF counters, cancellation mid-output, disk-full simulation, model-down test, malformed output, offline egress test, dependency/security scanning, docs, CI gates; test upgrade/restore.

**Exit:** reproducible benchmark report + known limitations; zero critical/high *unresolved exploitable* defects at intended local threat boundary (exceptions documented and gated); offline operation after caching; no secret scan failures.

### Phase P8 — Release candidate / controlled local cutover

**Tasks:** versioned installer/setup documentation or reproducible scripts (no automatic unsafe privileged execution); migration guide, license inventory and notices, user guide/troubleshooting, verification script, changelog, release manifest; prepare separate manual deployment ADR for any future public service.

**Exit:** all Section 12 gates met; no public deployment or destructive changes; user can run from documented clean install. Final report includes exact commands/results, model versions and outstanding risks.

---

## 11. Dependency, failure and rollback strategy

| Failure scenario | Safe behavior | Recovery |
|---|---|---|
| Ollama missing or model unavailable | Readiness `degraded`; disable generation without deleting draft | Install/pull known model with explicit user action, rerun doctor |
| GPU OOM / model load failure | Return bounded `MODEL_RESOURCE_EXHAUSTED`, queue backs off; no cloud fallback | Unload 9B, select 4B or CPU mode, reduce context, retry idempotently |
| VoiceStudio missing, model not installed, voice invalid | Block render before job claim; show exact engine/model issue | Install compatible engine/check license, reselect voice |
| VoiceStudio restarts during turn | Retry bounded, keep valid cached segments | Resume same approved revision, preserve exact model/voice manifest |
| Power loss or worker killed | Lease becomes stale; never publish corrupt output | Recovery script verifies temp outputs, restarts/resumes under limits |
| DB migration fails | Transaction rolls back, backup remains | Restore backed-up SQLite in isolated copy; only switch after integrity check |
| MP3 export error | Master WAV preserved, export stays pending/failed | Retry export only; never re-run TTS unless necessary |
| Security or license issue discovered | Disable affected model/route, stop release | Select approved alternative, update inventory, document decision |
| UX regression | Maintain pre-change branch and recorded baseline | `git switch` back; data schema backup; preserve outputs |

**Rollback sequencing:** no public cutover. Keep `main` untouched; feature-flag the new pipeline during migration; preserve existing working frontend and don't overwrite production assets; test DB migrations in copies; keep last compatible local build. Remote revert requires separate explicit authorization and cannot be represented as automatically safe.

---

## 12. Release acceptance matrix (non-negotiable gates)

| Gate | Test evidence | Pass criteria |
|---|---|---|
| G-01 Baseline integrity | Original checkout builds and baseline report | No unexplained loss of existing functionality |
| G-02 Local-only inference | Network intercept/deny external egress after prefetch | No hosted LLM/TTS calls or fallback; app surfaces missing local services |
| G-03 LLM correctness | 20-topic structured benchmark | Schema validity >=95% first try; 100% approved schema or explicit failure; no silent turn loss |
| G-04 Speech correctness | 2 voice lines + 5-min dialogue WAV/MP3; inspect ffprobe | Proper sample rate, duration, playable master and export, correct voices |
| G-05 Timeline correctness | Synthetic audio boundary fixtures | All start/end samples within 1 frame of expected PCM timeline; seek aligns visually |
| G-06 Job durability | kill/restart/cancel/retry/load tests | No double publish, no orphan leaked final artifact, valid recovery |
| G-07 Security | Host/CORS/SSRF/path traversal/oversize/secret scanning tests | Blocked unsafe routes; loopback-only; no embedded credentials |
| G-08 Legal/license gate | Model+code inventory and specific terms | All enabled models permitted in documented usage; no silently enabled unreviewed weights |
| G-09 Data integrity | CRUD, migration, backup/restore, disk-full tests | No lost approved revisions; final artifacts atomic and verifiable |
| G-10 UX | Browser E2E core journey, responsiveness, keyboard checks | No blocker for topic→approve→audio→download; accessible progress/errors |
| G-11 Dependency integrity | pinned locks, dependency audit, SBOM, reproducible setup | No unreviewed risky install scripts; clear versions |
| G-12 Documentation | Fresh Windows manual test + `doctor` | Reproducible boot and actionable troubleshooting |

### 12.1 Required automated test suites

- **Backend unit** (`pytest`): Pydantic schema, revisions, job state machine, temp file cleanup, PCM sample counting, path security, idempotency, format validation.
- **Contract** (`pytest` + mock HTTP): Ollama malformed/incomplete JSON, VoiceStudio 401/404/429/500, content-type mismatch, model discovery, timeouts, request limits.
- **Integration** (local opt-in markers): real Ollama 4B generation and real VoiceStudio 2-voice WAV; skip clearly with explanation when models unavailable, never call hosted services.
- **Frontend** (Vitest/Testing Library): wizard, editor, approval, polling, errors, cancel, keyboard, display sample timelines.
- **E2E** (Playwright): new project → draft → edit → approve → render → seek → export, plus recovery after browser refresh.
- **Security checks:** no non-loopback listeners, locked origins/hosts, malformed paths, symlink path escape, oversize audio/JSON, controlled FFmpeg subprocess; audit packages.
- **Evaluation harness** (reproducible local): JSON schema pass rate, repeated-turn checks, GPU usage, RTF, audio duration and human rubric. Mark objective vs subjective metrics.

### 12.2 Performance budget procedure

Do not hardcode speculative tokens-per-second or podcast wall-clock promises. Gather **five warm + one cold** trials per model on the actual device. Report median and p95 where enough samples exist, peak VRAM/RAM, queue wait, TTS audio seconds vs compute seconds, export latency, throughput, and OOM/timeout rates. Try 4B @4k ctx, 9B @4k only after observing residency, concurrent CPU KittenTTS, and explicit model unload when switching GPU-heavy engines. Set release budgets from the **measured baseline**; publish hardware and checkpoint info with each figure.

---

## 13. Decision log, blockers, future evolution

### 13.1 Mandatory open decisions to resolve during P0/P1

1. **Current Vercel production usage:** confirm deployment exists and must remain untouched; all work stays on isolated branch and local routes.
2. **VoxGen project license:** README advertises MIT but root LICENSE not found; clarify ownership/attributions before distribution.
3. **Model checkpoint terms:** capture precise revision/digest and weight license for Qwen, KittenTTS, PocketTTS and any additional model; record user acknowledgment where needed.
4. **VoiceStudio redistribution implications:** AGPL applies to VoiceStudio; API composition may still require analysis before proprietary network service. Do not guarantee independence implies a proprietary-safe integration.
5. **Actual hardware:** confirm dedicated RTX 5070 VRAM via `nvidia-smi`; record CPU/RAM/storage/free space; no assumptions about CUDA runtime wheel compatibility.
6. **Audio export quality:** choose mono WAV master / MP3 output spec backed by actual listening/FFmpeg tests.
7. **Privacy/retention:** default keep projects locally until user deletion, remove scratch on finish, cap logs, opt-in voice reference storage.

### 13.2 Future releases (not automatic scope)

- **v1.1:** reusable prompt recipes, cached per-turn regeneration, audio mastering presets, visual waveform, richer queue inspection.
- **v1.2:** GPU-accelerated experimental TTS with device scheduling; offline Whisper ASR for local caption alignment and pronunciation quality tests; optional curated model discovery.
- **v2:** user-provided-document RAG with citations (licensed local embedding model); multi-speaker support beyond two; local Docker compose distribution; advanced audio editing.
- **v3 / separate program:** optional remote self-hosted service with TLS/auth/rate limits/user accounts/cloud GPU deployment and thorough AGPL/model-use review. Must not inherit v1's loopback trust assumptions.

---

## 14. Implementation conduct and reporting

The coding agent must run phases sequentially through their acceptance gates, commit small coherent changes, test in place, and explicitly distinguish verified behavior from plans/assumptions. It may implement safe, reversible local changes autonomously on a new branch. It must **never** modify production deployment, DNS, remote secrets, public servers, enable paid services, redistribute restricted weights, or delete user data without a separate explicit user authorization. It must not claim a smoke test passed if runtime dependencies were unavailable: mark blocked, provide exact manual action, and continue safely with mock-driven development where possible.

**For every phase deliver:** changed paths, architectural rationale, test commands and outputs, model/runtime versions, known risks, acceptance gate status, rollback reference, and next actions. Finishing the code is not the same as achieving a tested, ready product.

### 14.1 Definition of Done for complete transformation

- The original paid-provider API flow is no longer required or reachable from the new product path; no hidden hosted model fallback exists.
- The local product can generate, edit, render and export a podcast offline after setup.
- Source is structured and versioned; audio assembly is PCM-based and timeline-accurate.
- Jobs are durable, bounded, cancellable and recoverable; files published atomically.
- Security boundaries, licenses, model constraints and voice consent are enforced.
- All G-01 through G-12 gates have documented evidence or explicitly documented blocking prerequisites; a release cannot be certified while mandatory gates are blocked.
- The repository includes accurate setup, tests, license notices, model manifest and benchmark methodology; the public deployment is preserved untouched.

---

## 15. Official primary references (verify at implementation time)

- VoxGen baseline: <https://github.com/Bijay-Thakur/AI-Podcast-Generator>
- VoiceStudio source: <https://github.com/debpalash/VoiceStudio>
- VoiceStudio API: <https://github.com/debpalash/VoiceStudio/blob/main/docs/agentic-voice.md>
- VoiceStudio local auth: <https://github.com/debpalash/VoiceStudio/blob/main/docs/api-auth.md>
- VoiceStudio Windows install: <https://github.com/debpalash/VoiceStudio/blob/main/docs/install/windows.md>
- VoiceStudio private service: <https://github.com/debpalash/VoiceStudio/blob/main/docs/production-private-api.md>
- VoiceStudio license: <https://github.com/debpalash/VoiceStudio/blob/main/LICENSE-NOTICE.md>
- VoiceStudio KittenTTS engine: <https://github.com/debpalash/VoiceStudio/blob/main/docs/engines/kittentts.md>
- VoiceStudio PocketTTS engine: <https://github.com/debpalash/VoiceStudio/blob/main/docs/engines/pockettts.md>
- Ollama models: <https://ollama.com/library/qwen3.5>
- Ollama API: <https://docs.ollama.com/api>
- Qwen3.5-4B weights/license: <https://huggingface.co/Qwen/Qwen3.5-4B>
- Qwen3.5-9B weights/license: <https://huggingface.co/Qwen/Qwen3.5-9B>
- KittenTTS Mini 0.8 weights/license: <https://huggingface.co/KittenML/kitten-tts-mini-0.8>
- Kyutai PocketTTS weights/license: <https://huggingface.co/kyutai/pocket-tts>
- FastAPI: <https://fastapi.tiangolo.com/>
- SQLite WAL: <https://www.sqlite.org/wal.html>
- FFmpeg / ffprobe: <https://ffmpeg.org/documentation.html>

**Document change control:** If observed versions, hardware, model capabilities, or legal terms differ at implementation time, create an ADR and update this plan before continuing; never silently substitute a hosted model or break the local-first constraint.
