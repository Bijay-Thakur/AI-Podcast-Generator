# VoxGen Local verification report — 2026-12-02

## Local model setup update — 2026-12-08

- Installed Ollama 0.40.21 and pulled `qwen3.5:4b` (`d8b0f5e9760c`, 3.3 GB). `ollama ps` showed the model loaded 100% on the RTX 5070 GPU at 4096 context tokens. A real VoxGen adapter call produced a five-section outline and a 28-turn HOST/GUEST dialogue in 23.4 seconds on a warm model. Initial outline output contained placeholder labels; the prompt and validation were tightened, then a real outline returned topic-specific descriptions.
- Installed VoiceStudio 0.5.10 from the project's linked `VoiceStudio-Labs/VoiceStudio` official mirror because the previously documented `debpalash/VoiceStudio` URL returned 404. The Windows release binary is unsigned; its SHA-256 matched both the release asset digest and the project's download page: `8d4233e91e7b96f301ceee94bb004ed87a54fe99aa4e41fadcab056de77399a7`. It installed under `D:\Projects\VoxGen AI\VoiceStudio` and is excluded from Git. Local `/health` returned `ok` on CUDA.
- The VoiceStudio 0.5.10 voice endpoint exposes KittenTTS presets through `engines[].preset_voices`, while `voices[]` also contains aliases to the active OmniVoice engine. VoxGen's discovery was changed to select only the exact KittenTTS presets. A real KittenTTS request returned a 24 kHz, mono, 16-bit WAV: female preset 5.58 seconds, male preset 4.60 seconds. The test files are ignored under `local-data/`.
- Started Vite, FastAPI and a local worker using ignored `local-data/demo`. The readiness endpoint reported Ollama/model and VoiceStudio available, while FFmpeg and the speech review/checkpoint gates remained false. The live `/api/v1/voices?model_id=kittentts` returned exactly eight preset voices. A project created through the API queued an outline job that completed and stored a 30-turn draft revision with the full Qwen model digest. The browser UI itself was not automated.
- `backend/tests`: 15 passed, one Starlette deprecation warning. Ruff passed on `backend/`. No real FFmpeg export or full VoxGen render was run. The exact KittenTTS checkpoint file digest, explicit model/voice rights review, audio listening QA and all other open release gates remain outstanding. The current smoke clips are local setup evidence, not commercial-release clearance.

### Portable audio tooling follow-up — 2026-12-08

- Downloaded the FFmpeg 9.1 Windows essentials ZIP linked from ffmpeg.org, verified SHA-256 `b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd` against the publisher's checksum file, checked ZIP entry paths, and extracted it only under ignored `local-data/tools/`. Both `ffmpeg` and `ffprobe` report version 9.1. Encoded the real 4.60-second KittenTTS male test clip to MP3 and probed a 4.619167-second output. This checks the local encoder path; a complete VoxGen render remains untested.
- `scripts/dev.ps1` and `scripts/doctor.ps1` discover this portable development copy. Vite ignores the local model/tool data directory after a large ZIP download caused a watcher `EBUSY` failure. Worker startup retries its existing lease for up to 35 seconds to allow an immediate local restart.
- Located VoiceStudio's cached Hugging Face revision `c02725660cea441db4c383af69f1f26f5cd00947`: ONNX SHA-256 `0f5bbae4fc4800c98dbc544a87ecfa79510de2fb8222db30d12e5bfe9177df91`; `voices.npz` SHA-256 `40ad2638952b77b7b2f30127e2608e169fc69dd256b53bd8aaa3409a33193c42`. Current readiness has Ollama, its model, VoiceStudio, and FFmpeg available. It remains `degraded` because the user has not reviewed the KittenTTS terms or set the review and checkpoint environment values. No review flag was set, and no full render was attempted.
- Follow-up checks: 15 backend tests passed (one upstream deprecation warning), Ruff passed, frontend build passed, ESLint passed, and doctor found both model services plus portable FFmpeg/ffprobe. Vite served HTML over loopback with `curl.exe`; the Vite proxy returned readiness JSON. PowerShell `Invoke-WebRequest` returned 404 on the UI route in this shell even while `curl.exe` returned 200, so browser UI behavior remains unverified.

### Audio generation and studio redesign follow-up — 2026-12-08

- User reported repeated HTTP 403 on `render-jobs`. The backend was enforcing a model terms review and digest gate, but the UI allowed the render button to send the request without explaining or completing the review. Added `GET/POST /api/v1/speech-review`: the API hashes the installed KittenTTS ONNX checkpoint, requires an explicit personal-use review action for that exact digest, and stores it in `model_records`. A changed checkpoint invalidates the review. The render button is disabled until review, approved revision, two voices, and local services are ready. No license was accepted by the agent; the user explicitly confirmed review of VoiceStudio and KittenTTS for personal use in chat, and that review was recorded locally against SHA-256 `0f5bbae4fc4800c98dbc544a87ecfa79510de2fb8222db30d12e5bfe9177df91`.
- Render job `8cb7af51-d08d-43cd-b97b-c0402f2261f5` for project `481605c0-4232-440e-8d5c-8cee537272f3` completed all 30 turns with male/female KittenTTS presets. It published WAV, MP3, transcript and manifest artifacts under ignored `local-data/demo`. `ffprobe` measured WAV 359.346500 seconds and MP3 359.368542 seconds; the timeline has 30 entries and ends at 8,624,316 samples. WAV and MP3 SHA-256 matched their database artifact records. FFmpeg decoded the MP3 without an error and measured mean volume -19.5 dB and peak -3.4 dB. A ranged HTTP GET returned 206 and 16 bytes. Media responses now use inline disposition for in-app playback; exports retain download links.
- Replaced the local UI's full-screen purple gradient with a responsive, pastel claymorphism studio: tactile cards and controls, a workspace navigation rail, focused setup/script/audio views, section-based turn editing, service status and job progress, and an explicit voice review card. `npm run build`, `npm run lint`, and the initial-dashboard server-render smoke pass; 16 backend tests and Ruff pass. The browser access host was unavailable, so the new dynamic UI, keyboard flow, screen readers, and actual human listening remain unverified. The local API and Vite respond over loopback. Readiness is `ready` for this reviewed personal-use setup.

**Decision: NOT READY for release.** This report distinguishes executable code and mock checks from real-model acceptance. It applies to local feature branch `feature/voxgen-local-first` based on `739afa9e05e984da1b00f86f826bbb770eac8d0f`. Public deployment and remote services were not changed.

## Original environment and command evidence (2026-12-02)

Windows workstation: Python 3.14.7 (3.12 unavailable), Node 24.19.0, npm 11.17.0, RTX 5070 Laptop GPU, 8151 MiB VRAM, NVIDIA driver 591.91. Ollama, VoiceStudio, FFmpeg and ffprobe are absent. No real model digest, VoiceStudio version, TTS checkpoint hash, GPU utilization under inference, or benchmark speed was measured. `scripts/doctor.ps1` reports both model services missing. The optional `experiments/local_podcast.py` did not run.

| Command | Actual result |
|---|---|
| Baseline `npm.cmd ci --cache .\.npm-cache` | PASS, 528 packages; 39 baseline advisories |
| Baseline `npm.cmd run build` | PASS before edits |
| Baseline `npm.cmd run lint` | FAIL before edits: no ESLint config |
| Baseline `npm.cmd test -- --run` | FAIL before edits: no test script |
| `.\.venv\Scripts\python.exe -m pytest backend/tests -q --basetemp local-data/pytest-venv` | PASS, 15 tests, one Starlette deprecation warning |
| `.\.venv\Scripts\ruff.exe check backend scripts/backup.py scripts/export_openapi.py experiments/local_podcast.py` | PASS |
| `npm.cmd run api:types`; `npm.cmd run build`; `npm.cmd run lint` | PASS after changes |
| `npm.cmd run test:ui` | PASS, initial dashboard server-render smoke only |
| `.\.venv\Scripts\python.exe -m pip_audit -r backend\requirements.lock` | PASS on final lockfile: no known vulnerabilities found |
| `npm.cmd audit --json` | FAIL release gate: 38 advisories, 4 critical (before transient frontend test package experiment; see below) |
| `npm.cmd audit --omit=dev --json` | FAIL release gate: 7 runtime advisories, 1 critical (`proxy-addr`) |
| `scripts/smoke.ps1` with local API running | Exit 1 as designed: readiness degraded, Ollama/speech/FFmpeg/model false |
| Local `curl.exe` to API and Vite | API liveness JSON and Vite HTML returned over loopback |
| Browser UI automation | BLOCKED: browser access host unavailable |

The temporary Vitest 0.34 test dependency was removed after it introduced two critical dev advisories. No Vitest/Playwright browser tests were executed. Python and npm SBOMs were generated under ignored `local-data/`; the first Python SBOM attempt was blocked by sandbox network permission, and the escalated rerun succeeded.

## Original phase checkpoints (2026-12-02)

| Phase | Status | Verified | Remaining |
|---|---|---|---|
| P0 audit/rollback | COMPLETE | Baseline SHA, build, source inventory, unchanged plan hash, branch and rollback | Hosted baseline generation not exercised without keys |
| P1 model preflight | PARTIAL | Doctor runs; local-only spike compiles; hardware captured | Install/review Ollama, VoiceStudio, FFmpeg, Python 3.12; real clips and latency |
| P2 API/persistence | PARTIAL | CRUD, revision conflicts, backup/restore, additive migration test, OpenAPI | Python 3.12 and fresh Windows test |
| P3 local dialogue | PARTIAL | Fixed-loopback mock contracts, bounded JSON repair, outline/draft/refine code and revision tests | 20 real topics, first-pass rate, human ratings |
| P4 durable worker | PARTIAL | Separate process, lease/heartbeat, idempotency, cancel/retry and stale recovery under tests | Actual kill/restart, disk-full and simultaneous-worker stress |
| P5 speech/audio | PARTIAL | Mock VoiceStudio contract, canonical PCM sample-boundary test, manifest/worker orchestration | Real 2-voice TTS, FFmpeg mastering, playable 5-minute WAV/MP3, listening QA |
| P6 studio UI | PARTIAL | Build/lint, initial dashboard SSR, typed API requests, server-sourced revisions/jobs | Browser flow, keyboard, responsive and screen-reader checks |
| P7 QA/hardening | PARTIAL | 15 backend tests, Ruff, npm/pip audits, SBOM, mock local-only transport | Real offline/egress, frontend interaction/E2E, stress and performance |
| P8 docs/packaging | PARTIAL | README, API/privacy/license/rollback docs, doctor/dev/smoke/backup scripts, CI draft | Fresh Windows manual setup, legal review and all release gates |

## Original G-01 through G-12 release gates (2026-12-02)

| Gate | Status | Evidence and blocker |
|---|---|---|
| G-01 Baseline integrity | PASS | Baseline `npm ci` and `npm run build` succeeded, audit recorded; `vercel.json` unchanged and `main` preserved. Actual paid-provider workflow was not exercised. |
| G-02 Local-only inference | BLOCKED | Fixed `127.0.0.1` adapter URLs and `httpx` mock transport assertions pass. External egress denial with real cached models not run. |
| G-03 LLM correctness | BLOCKED | Schema, repair cap, revision tests pass. The 20-topic dataset exists but was not run against Qwen; no 95% first-pass claim. |
| G-04 Speech correctness | BLOCKED | Mock WAV contract and worker orchestration pass; mock encoder output is explicitly not a valid MP3. Real two-voice/5-minute export not run. |
| G-05 Timeline correctness | BLOCKED | Synthetic 2400+6000+4800 frame fixture matches 13200 frames exactly. Browser seek alignment and mastered output not verified. |
| G-06 Job durability | BLOCKED | Duplicate key, queued cancel/retry, stale lease recovery, artifact publication mock tests pass. Forced worker kill, disk-full and concurrency stress not run. |
| G-07 Security | BLOCKED | Host/origin/local-header, oversized body and path-escape checks tested; fixed loopback model endpoints. Symlink, secret scan, non-loopback listener and failure-injection suite incomplete. |
| G-08 License/consent | BLOCKED | Model-card licenses and VoiceStudio AGPL notice inventoried; exact installed digests and VoxGen root/asset rights unresolved. Render requires explicit review flag and digest, which are not set here. |
| G-09 Data integrity | BLOCKED | CRUD, SQLite backup/restore and pre-migration snapshot tests pass; no full disk or interrupted publish test. |
| G-10 UX | BLOCKED | Type/build/lint and initial SSR dashboard pass. Browser host unavailable; no dynamic E2E, responsive or WCAG 2.2 AA audit. |
| G-11 Dependencies | FAIL | Final Python lockfile audit found no known issues; npm audit reports 38 advisories including four critical and runtime reports seven including one critical. CI is a draft and was not run. |
| G-12 Windows setup | BLOCKED | Doctor runs and reports missing services. Python 3.12, FFmpeg/VoiceStudio and fresh install validation absent. |

## Security and dependency decision

The critical runtime `proxy-addr` advisory sits in an old Express dependency chain. No tracked source imports Express, CORS, dotenv or express-rate-limit; `server.js` is missing. Removing those old packages was attempted to reduce risk, but **automatic approval review rejected that action** because changing the shared manifest/lockfile could affect the preserved production build. No workaround was used. The risk remains open; the maintainer must authorize and test a separate dependency removal or update against the production build. The two newly introduced critical Vitest advisories were avoided by removing only the newly added test packages.

## Next required actions

1. Resolve the root license and asset rights. Personal-use review of the installed VoiceStudio/KittenTTS combination was recorded locally; commercial use and redistribution rights remain unresolved. A changed checkpoint requires another review.
2. Validate with Python 3.12 on a fresh Windows setup. Ollama Qwen3.5 4B, VoiceStudio/KittenTTS and FFmpeg/ffprobe are installed and locally exercised on this workstation; no setup script accepts terms or downloads models.
3. Run the 20-topic evaluation, egress-denied offline smoke, human audio listening QA and benchmark measurements. One two-voice 5:59 render and media probe completed; broader acceptance remains open.
4. Run actual worker kill/cancel/disk-full/restart tests and browser E2E/accessibility on a fresh Windows installation.
5. Resolve npm advisories with a production-preserving dependency change and rerun audits/CI. Do not merge, deploy or label production-ready until all twelve gates pass.
