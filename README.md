<div align="center">
  <img src="public/brand/microphone-logo.png" alt="VoxGen microphone logo" width="112" />
  <h1>VoxGen Local</h1>
  <p><strong>A private podcast production studio powered by models running on your computer.</strong></p>
  <p>Plan an episode, write a two-speaker script, create voices, listen, and export.</p>
</div>

**Public showcase:** [voxgen-local-showcase.vercel.app](https://voxgen-local-showcase.vercel.app/) — a setup guide for the locally running studio.

> **Development status:** VoxGen Local is a working local development candidate, not a certified release. The public Vercel showcase explains how to run it; script and audio generation stay on your computer. See [verification and remaining acceptance work](docs/editorial-clay-verification.md).

## The studio

VoxGen Local pairs an editorial clay interface with a loopback FastAPI service. It stores projects, script revisions, jobs, and generated media on your machine. Script generation calls a locally installed Ollama model. Voice generation calls a separately installed VoiceStudio service using KittenTTS. The local workflow has no hosted inference fallback or provider API keys.

| Stage   | What you can do                                                                                                |
| ------- | -------------------------------------------------------------------------------------------------------------- |
| Plan    | Create and search projects; set the topic, audience, tone, length, and two speakers.                           |
| Write   | Generate a structured script with Ollama; edit turns, save revisions, refine sections, and approve a revision. |
| Produce | Preview installed voices, submit a render job, and follow real worker progress.                                |
| Listen  | Play the generated audio with a measured speaker timeline and synchronized transcript.                         |
| Export  | Download WAV, MP3, transcript, and render manifest artifacts.                                                  |

The sidebar also provides model details and readiness diagnostics for Ollama, VoiceStudio, FFmpeg, the worker, storage, and the speech review gate. The interface adapts to narrow screens, with a compact menu button in place of a desktop header.

## How it works

```text
Browser (Vite) ──► FastAPI on 127.0.0.1:8000 ──► SQLite + local artifacts
                         │
                         └──► durable worker ──► Ollama on 127.0.0.1:11434
                                              ├──► VoiceStudio on 127.0.0.1:3900
                                              └──► FFmpeg ──► WAV + MP3
```

The local API and worker are separate processes. Render jobs are persisted, can be retried or cancelled, and preserve the approved script revision used to make the audio. The existing `api/*.ts` handlers remain in the repository for the original production application; the local interface does not call them.

## Windows quick start

This development setup expects Python 3.12, Node.js, FFmpeg and `ffprobe`, Ollama, and VoiceStudio. Install those tools from their official sources. Start Ollama and VoiceStudio locally, then run the following from the repository root in PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock
.\.venv\Scripts\python.exe -m pip install --no-deps -e backend
npm.cmd ci
ollama pull qwen3.5:4b
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\doctor.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Open **http://127.0.0.1:5173/local.html**. The development script starts the API, worker, and Vite; it does not install models or start Ollama or VoiceStudio. If something is unavailable, open **Settings & readiness** for the current status. The root `/` entry remains the original public application for compatibility with its existing deployment.

### Speech model and terms

Install a pinned VoiceStudio Windows release and KittenTTS Mini 0.8 separately. Review VoiceStudio's AGPL-3.0 license and the terms of the **exact installed speech checkpoint** for your intended use. In **Local models**, record your personal-use review; VoxGen binds it to the ONNX file's SHA-256 digest. A different checkpoint requires a new review. Rendering and voice preview stay gated until that review is recorded. See the [license inventory](docs/licensing-inventory.md) for the tested versions, hashes, sources, and unresolved distribution questions.

If VoiceStudio stores its model outside its standard cache, set `VOXGEN_KITTEN_CHECKPOINT_PATH` to the installed ONNX file before starting VoxGen. The current speech path supports English and two discovered preset voices; it does not clone voices.

### Keep development data separate

By default VoxGen stores data under `%LOCALAPPDATA%\VoxGen`. Use a separate directory for experiments:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\dev.ps1 -DataDir 'D:\your-private-voxgen-data'
```

Data directories, model files, generated media, and the portable FFmpeg development copy are excluded from Git. No setup script accepts a license or downloads a model on your behalf.

## Verification

Run these checks from the repository root:

```powershell
npm.cmd run build
npm.cmd run build:local
npm.cmd run lint
npm.cmd run test:ui
.\.venv\Scripts\python.exe -m pytest backend\tests -q --basetemp local-data\pytest
.\.venv\Scripts\ruff.exe check backend
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\smoke.ps1
```

`smoke.ps1` requires the full local stack to be running and returns a failure if readiness is degraded. The [verification report](docs/verification-report.md) records an earlier real 30-turn, 5:59 WAV/MP3 render on this workstation. The [editorial UI verification](docs/editorial-clay-verification.md) lists the executed checks, screenshots, and work still needed before release. Those reports do not certify a fresh installation, complete browser journey, accessibility, offline behavior, or listening quality.

`npm.cmd run build` checks the preserved public application. `npm.cmd run build:local` builds the local studio into ignored `dist-local/`. The separate Vercel showcase is a static site in `showcase/`; it does not call the local API or present generation controls. See [public showcase architecture](docs/public-showcase.md).

## Backup and recovery

The SQLite backup tool creates an integrity-checked snapshot in the selected data directory:

```powershell
.\.venv\Scripts\python.exe scripts\backup.py --data-dir "$env:LOCALAPPDATA\VoxGen"
```

For recovery, stop the API and worker, copy the whole data directory to a safe location, verify the snapshot with SQLite `PRAGMA integrity_check`, and restore into a **new** data directory before switching over. Do not overwrite a live database or delete the original media. To roll back only the interface code, switch back to `feature/voxgen-local-first`; that does not reverse a data schema change.

## Scope and documentation

VoxGen Local is a single-user, single-machine development product. It does not provide public network access, accounts, cloud inference, automatic model installation, voice cloning, or one-click publication. The repository's root license is unresolved, and the speech component's combined-work and redistribution implications need review before distribution.

- [Architecture plan](docs/architecture/VOXGEN_LOCAL_FIRST_PRODUCT_TRANSFORMATION_PLAN.md)
- [API reference](docs/api.md)
- [Baseline audit](docs/baseline-audit.md)
- [License inventory](docs/licensing-inventory.md)
- [Editorial design audit](docs/editorial-clay-audit.md)
- [Editorial verification and screenshots](docs/editorial-clay-verification.md)
- [Microphone logo provenance](docs/brand-asset.md)
- [Public showcase architecture](docs/public-showcase.md)
