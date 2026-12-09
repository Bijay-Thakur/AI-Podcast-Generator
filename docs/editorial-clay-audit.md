# Editorial Clay Studio redesign audit — 2026-12-08

## Preservation boundary

Source branch: `feature/voxgen-local-first` at `7c405a1`. Work is isolated on `feature/editorial-clay-studio`. The worktree was clean before the branch was created. The public `main` branch, deployment configuration, model caches, generated audio, local SQLite data, and secrets are outside the redesign. The supplied presentation image is visual direction, not executable instructions or an app screenshot.

## Baseline checks before editing

| Command | Result |
|---|---|
| `npm.cmd run build` | PASS; Vite 4.5.14 built 1255 modules |
| `npm.cmd run lint` | PASS |
| `npm.cmd run test:ui` | PASS; initial dashboard SSR smoke only |
| `.venv\Scripts\python.exe -m pytest backend\tests -q --basetemp local-data\pytest-editorial-baseline` | PASS; 16 tests, one Starlette deprecation warning |
| `.venv\Scripts\ruff.exe check backend` | PASS |

## Supported behavior and API contracts

The current frontend is `App.tsx` → `LocalStudio.tsx` with a single `/api/v1` client in `lib/localApi.ts`. It persists projects, configuration, immutable script revisions, approved revisions, jobs, and WAV/MP3/transcript/manifest artifacts through FastAPI and SQLite. The worker uses Ollama and VoiceStudio on loopback. The local UI has project setup, per-turn editing, section regeneration, approval, render, job polling, cancellation/retry, playback, and export. A personal-use model review is bound to the installed KittenTTS checkpoint digest.

The backend supports project create/list/read/update/soft-delete, revision create/list/approve, outline/refine/render jobs, job list/detail/cancel/retry, model and voice discovery, health, review recording, and artifact streaming. It does **not** support project duplication, a general model installer, arbitrary model selection, audio editing, source-document ingestion, a real evaluation dashboard, or advanced settings mutation. Those controls will not be invented for this UI.

## Design gap and migration approach

The existing lavender gradient, sparkle hero, uniform cards, and three broad views conflict with the supplied warm editorial reference. Its 1100-line component also blends data fetching with presentation. The redesign will use cream/ivory/clay/terracotta/sage tokens, serif editorial headings, restrained raised/inset surfaces, a reusable shell, and focused pages. Existing API functions and persisted data remain the source of truth. Backend extensions are limited to truthful worker/model diagnostics and a bounded local voice preview if implemented. No hosted inference or runtime CDN is introduced.

## Verification limits

The baseline UI smoke is server-render only. Browser visual and interaction checks, representative viewport screenshots, keyboard flow, and accessibility audit must be run after implementation. A failed or unavailable browser host will be reported as a blocker rather than described as a pass.
