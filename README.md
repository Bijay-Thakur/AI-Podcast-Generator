# VoxGen Local

VoxGen Local is an in-progress, single-user podcast studio for a Windows workstation. It keeps projects and generated audio on the local machine. Dialogue generation uses a locally running Ollama model; speech uses a separately installed VoiceStudio engine. There is no hosted inference fallback in the new UI. **This branch is a development candidate, not a certified release.** The original public Vercel deployment remains on `main` and is untouched.

## What is implemented

The local path has the Editorial Clay Studio React interface, a FastAPI `/api/v1` service, SQLite projects and immutable script revisions, a separate durable worker, an Ollama adapter, a VoiceStudio adapter, PCM audio assembly, and WAV/MP3/transcript/manifest export. The interface includes a searchable project library, episode setup, three-panel script editor, real job queue, local voice previews, timeline playback, exports, model catalog, and service diagnostics. Ollama 0.40.21 with Qwen3.5 4B and VoiceStudio 0.5.10 with KittenTTS produced a real 30-turn script and a complete 5:59 local WAV/MP3 podcast on this workstation. Python 3.12, offline operation, fresh Windows setup, full browser journey, listening QA, and accessibility acceptance remain unverified. See [verification report](docs/verification-report.md) and [design verification](docs/editorial-clay-verification.md).

## Windows development setup

Run these commands in PowerShell from the repository root after reviewing third-party terms. Downloads are manual; these scripts never accept licenses or fetch models for you.

```powershell
# Install Python 3.12, Node.js, FFmpeg/ffprobe and Ollama from their official sources first.
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock
.\.venv\Scripts\python.exe -m pip install --no-deps -e backend
npm.cmd ci
ollama pull qwen3.5:4b
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\doctor.ps1
```

Install a pinned VoiceStudio Windows release separately, review its AGPL license and the exact KittenTTS Mini 0.8 checkpoint terms, install that engine, and check its available voice IDs through `http://127.0.0.1:3900/v1/audio/voices` under the `engines` entry for `kittentts`. On this workstation, VoiceStudio 0.5.10 was installed from the project's linked official mirror; the original upstream GitHub URL was unavailable on 2026-12-08. The downloaded `kitten_tts_mini_v0_8.onnx` checkpoint at Hugging Face revision `c02725660cea441db4c383af69f1f26f5cd00947` has SHA-256 `0f5bbae4fc4800c98dbc544a87ecfa79510de2fb8222db30d12e5bfe9177df91` (`voices.npz`: `40ad2638952b77b7b2f30127e2608e169fc69dd256b53bd8aaa3409a33193c42`). VoxGen hashes the installed ONNX file itself. In Local models, explicitly record your personal-use review. That local record unlocks rendering and voice preview for the exact checkpoint; a changed file requires another review. The older environment-variable review mechanism remains available for manual development setup.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Open `http://127.0.0.1:5173`. The API and worker bind only to loopback. The browser talks to FastAPI through the Vite proxy. If a service is missing, the UI shows a readiness warning. To use a different local data directory, run `scripts\dev.ps1 -DataDir 'D:\your-private-voxgen-data'`. Otherwise data lives under `%LOCALAPPDATA%\VoxGen`. If VoiceStudio keeps its model cache elsewhere, set `VOXGEN_KITTEN_CHECKPOINT_PATH` to the exact installed ONNX file before starting VoxGen. Do not place the data directory in Git.

On this workstation, the development script also discovers the portable FFmpeg 9.1 essentials build under ignored `local-data\tools\ffmpeg\ffmpeg-9.1-essentials_build\bin`. The portable ZIP SHA-256 is `b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd`. This copy is for local development and is not included in Git or a VoxGen distribution.

The local service never requests paid provider keys. The preserved `api/*.ts` serverless handlers still exist for the existing production deployment, but the local UI does not import or call them. Do not use `npm run dev:vercel` for the local workflow.

## Test and recovery

```powershell
$env:VOXGEN_DATA_DIR = "$PWD\local-data\test"
.\.venv\Scripts\python.exe -m pytest backend\tests -q --basetemp local-data\pytest
npm.cmd run build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\smoke.ps1
.\.venv\Scripts\python.exe scripts\backup.py --data-dir "$env:LOCALAPPDATA\VoxGen"
```

`smoke.ps1` returns nonzero when local dependencies are missing. A database backup is created with SQLite's online backup API and checked for integrity. For recovery, stop API/worker, copy the entire data directory to a safe location, verify the backup with `PRAGMA integrity_check`, and restore it to a **new** data directory first. Do not delete original media or overwrite a live database. Code rollback is `git switch main`; it does not revert the new local data schema.

## Architecture and limits

```text
Browser/Vite → FastAPI (127.0.0.1:8000) → SQLite + local artifacts
                                   ↘ separate worker → Ollama (127.0.0.1:11434)
                                                     → VoiceStudio (127.0.0.1:3900)
                                                     → FFmpeg → PCM WAV + MP3
```

The v1 speech path is English-only, two-speaker, with discovered preset voices. Voice cloning, hosted inference, accounts, public network access, automatic model downloads, and publishing are out of scope. Jobs are single-machine and cooperative; real-model performance and audio quality must be measured before release. The project root license is unresolved; do not distribute binaries or claim commercial rights from this branch. See [license inventory](docs/licensing-inventory.md), [architecture plan](docs/architecture/VOXGEN_LOCAL_FIRST_PRODUCT_TRANSFORMATION_PLAN.md), [baseline audit](docs/baseline-audit.md), and [API reference](docs/api.md).
