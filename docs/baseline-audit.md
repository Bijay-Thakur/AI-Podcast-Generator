# Baseline audit — 2026-12-02

Repository: `Bijay-Thakur/AI-Podcast-Generator`. Baseline `main` SHA: `739afa9e05e984da1b00f86f826bbb770eac8d0f`. The checkout was clean before `npm ci`; work is on `feature/voxgen-local-first`. The public Vercel deployment and `vercel.json` are outside this local cutover. No remote settings, secrets, data, DNS, or deployment were changed.

## Inventory

Root: React 18, TypeScript 5, Vite 4, Tailwind, `App.tsx`, `components/`, `lib/`, `api/`, `public/`, `styles/`, `vercel.json`, root docs. No tracked backend, tests, ESLint config, root `LICENSE`, or `server.js`. `server.js` is gitignored despite `dev:local` invoking it. No `.env*` file was found. `api/generate-script.ts` and `api/refine-script.ts` call Gemini/OpenAI; `api/generate-voice.ts` calls ElevenLabs and returns base64; `api/health.ts` exposes provider-key presence; `api/get-voice-ids.ts` reads provider configuration. `lib/backendApi.ts` targets `/api/generate-*`; `lib/podcast-api.ts` parses text with regular expressions, concatenates encoded audio bytes and stores estimated timing in `sessionStorage`. `ScriptEditor.tsx` offers Gemini/ChatGPT; `PodcastGenerator.tsx` uses browser-side synthesis and local/session storage. `PodcastAssistant.tsx` has a useful topic → script → audio flow. `vite.config.ts` proxies `/api` to port 3000. `vercel.json` retains the remote serverless configuration and is not edited.

The original interface was not exercised with paid provider credentials. Its static build succeeded; that does not demonstrate the hosted generation flow. The baseline contains no automated test script. Lint fails before any change because no ESLint configuration exists.

## Baseline commands and observations

| Command | Result |
|---|---|
| `npm.cmd ci --cache .\.npm-cache` | PASS, 528 packages; npm reports 39 vulnerabilities (2 low, 7 moderate, 26 high, 4 critical) in the baseline tree |
| `npm.cmd run build` | PASS, `tsc && vite build`; Tailwind glob and stale browser-data warnings |
| `npm.cmd run lint` | FAIL, missing ESLint configuration |
| `npm.cmd test -- --run` | FAIL, no `test` script |
| `nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader` | RTX 5070 Laptop GPU, 8151 MiB, driver 591.91 |
| `node --version`; `npm.cmd --version`; `python --version` | 24.19.0; 11.17.0; 3.14.7. Python 3.12 absent. |
| `Get-Command ollama,ffmpeg,ffprobe` | None found. Ports 11434 and 3900 did not respond to bounded probes. |

## Risk and migration route

1. P0: preserve Git baseline and production files; copy specification, document data inventory and rollback.
2. P1: local runtime doctor and model spike; real model tests blocked by missing Ollama, VoiceStudio, FFmpeg and exact model terms.
3. P2: loopback FastAPI, strict contracts and additive SQLite migrations; test with disposable data directory.
4. P3: Ollama-only structured outline/dialogue and revision approval; mock tests until model installed.
5. P4: single separate durable worker, verified cache, atomic artifacts and recovery.
6. P5: VoiceStudio adapter, PCM mastering and sample timeline; real audio blocked until tools/models installed.
7. P6: route local UI to `/api/v1` and retain old serverless files for production preservation.
8. P7–P8: security, offline, accessibility, performance, licensing, setup, release gate evidence. Never mark real-model or clean-Windows gates passed from mocks.

## Data and rollback

No pre-existing workspace `.env`, SQLite database, generated media, or user project files were found. Browser `localStorage` and `sessionStorage` may hold user data on existing installations, outside this checkout; do not clear them. New SQLite migrations use a separate `%LOCALAPPDATA%\VoxGen` data directory (or `VOXGEN_DATA_DIR`), backed up before migration. Roll back code with `git switch main`; do not downgrade or delete the local data directory. Restore a verified database backup separately if required. No remote cutover occurs in this branch.
