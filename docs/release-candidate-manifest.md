# Local-first development handoff manifest

Status: **development candidate only**. Baseline `739afa9e05e984da1b00f86f826bbb770eac8d0f`; feature branch `feature/voxgen-local-first`. No merge, push, deployment, DNS, remote secret or production data change.

## Before and after

Before: browser React UI → Vercel serverless Gemini/OpenAI/ElevenLabs; browser-side MP3 byte concatenation and session timing. After on this branch: browser React UI → loopback FastAPI → SQLite/artifact store; separate worker → loopback Ollama and VoiceStudio → FFmpeg PCM master/MP3. The old serverless handlers and `vercel.json` remain in Git for production preservation and rollback.

## Changed areas

- `.gitignore`, `.eslintrc.cjs`, `package.json`, `package-lock.json`, `tailwind.config.js`, `vite.config.ts`: local tooling, strict dev proxy, generated API types and builds.
- `App.tsx`, `components/LocalStudio.tsx`, `lib/localApi.ts`, `lib/generatedApi.ts`: local dashboard, project setup, versioned script, job/render/playback/export and typed client.
- `backend/pyproject.toml`, `backend/requirements.lock`, `backend/openapi.json`, `backend/voxgen/**`: FastAPI contracts, SQLite migration, local LLM/TTS adapters, worker, PCM/audio mastering and evaluation dataset.
- `backend/tests/**`: persistence, revision, security boundary, worker, sample timeline, adapter mock checks.
- `scripts/doctor.ps1`, `dev.ps1`, `smoke.ps1`, `backup.py`, `export_openapi.py`, `ui-smoke.mjs`, `experiments/local_podcast.py`: setup diagnostics, loopback launch, safe backup, contract generation and optional integration spike.
- `README.md`, `CHANGELOG.md`, `docs/**`, `.github/workflows/local-ci.yml`: architecture, baseline, licensing, API/privacy, archived legacy setup guides, verification and CI draft.

## User journey status

Topic → outline → dialogue edit → approve → TTS → audio → export: **mock-backed backend portions PASS; complete real browser journey BLOCKED** by missing Ollama, VoiceStudio, FFmpeg and browser access. No real model outputs or quality scores were fabricated.

## Setup, tests, backup and rollback

Use the exact PowerShell commands in the root README. `scripts/doctor.ps1` names missing prerequisites; `scripts/dev.ps1` starts only loopback API/worker/Vite; `scripts/smoke.ps1` exits nonzero when readiness is degraded. Run `scripts/backup.py` to snapshot SQLite, copy project artifacts separately, and restore only to a new directory after integrity verification. Code rollback: `git switch main`. Keep the local data directory; do not run destructive Git cleanup.

## Versions and remaining decisions

Development environment: Python 3.14.7, Node 24.19.0, npm 11.17.0, RTX 5070 Laptop GPU 8151 MiB/driver 591.91. Target Python 3.12 is untested. Ollama/VoiceStudio/FFmpeg versions, Qwen and KittenTTS digests, VRAM use, cold/warm latency and TTS RTF are **not measured**. Qwen/KittenTTS model cards label Apache-2.0; VoiceStudio is AGPL-3.0-only; VoxGen root license and actual installed model terms remain review gates. See `docs/verification-report.md` for complete G-01–G-12 evidence and blockers.
