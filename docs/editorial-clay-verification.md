# Editorial Clay Studio implementation and verification

Date: 2026-12-08. Branch: `feature/editorial-clay-studio`, based on `feature/voxgen-local-first` at `7c405a1`. This is local development work. No deployment, remote data, DNS, or secrets were changed.

## Delivered

- Replaced the lavender studio with warm cream, ivory, clay, terracotta, and sage surfaces, serif editorial headings, restrained raised controls, and responsive navigation. The microphone illustration is a generated static asset under `public/illustrations/`; runtime inference remains self-hosted.
- Split the former 1100-line screen into a controller, shell, and pages for home, project library, episode setup, script studio, render queue, voice/audio studio, local models, and settings/readiness.
- Connected project search and management, configuration, revision save/approval, section refinement, real job progress/cancel/retry, local voice preview, audio timing, transcript and export links to the existing local API. Timeline blocks use the render manifest's measured start/end times; no synthetic waveform or sample status is shown.
- Added worker-heartbeat readiness, installed Ollama digest/size/quantization display, and a bounded voice preview endpoint. Preview requires the exact installed KittenTTS checkpoint personal-use review and a voice ID offered by local VoiceStudio.
- Regenerated `backend/openapi.json` and `lib/generatedApi.ts` after the API change.

## Design system

The interface uses `styles/clay.css` tokens for cream background (`#F5F1E8`), ivory surfaces (`#FFFCF6`), terracotta actions (`#A34E36`), sage speaker surfaces (`#DCE7DF`), warm text (`#292722`), a visible border, and restrained raised shadows. Georgia is the local serif fallback for editorial headings and dialogue; Inter falls back to Segoe UI/Arial for controls. No font CDN or runtime image service is used. The generated hero PNG is a static build asset. Main panels use 18–22px corner radii; dense dialogue, form, and job rows use lighter depth. Focus rings, labels, text speaker names, reduced-motion handling, and a mobile navigation drawer are in place.

## Page map

| Page | Data and working controls |
|---|---|
| Home | Real recent projects, workflow links, current readiness, new episode |
| Projects | Search/sort actual projects, open, edit details, soft delete with confirmation |
| New episode / setup | Topic, audience, tone, duration, English, speaker names/personas; save project or generate through Ollama when available |
| Script studio | Actual outline, structured turn edit/add/delete/reorder, revision save/history, section refinement, script approval |
| Render queue | Persisted jobs, actual stage and 0–100 progress, details/events, cancel/retry/listen |
| Voices and audio | Installed voice IDs and languages, real local WAV preview, approved-revision render, measured speaker timeline, synchronized transcript, play/pause/seek/volume/speed |
| Export | Existing WAV/MP3/transcript/manifest artifacts, actual file sizes and render provenance |
| Local models | Installed Qwen and KittenTTS status, Ollama size/quantization/digest, speech digest and review links/gate |
| Settings/readiness | Ollama, model, VoiceStudio, FFmpeg, worker, review, disk checks with conditional setup guidance |

### Screenshots

Captured from the running local stack in the VS Code integrated browser and cropped to the app viewport. Desktop captures are approximately 1644 × 878; narrow captures are approximately 434 × 878. The project content shown comes from the existing local demo render. The screenshots show the visible viewport rather than a full-page scroll capture.

These captures document the initial editorial layout. A later branding refinement replaced the sidebar icon with `public/brand/microphone-logo.png` and removed the desktop top bar. The current headerless home and projects screens were inspected at desktop width in the VS Code integrated browser, and the mobile menu was opened and closed in Brave at a narrow viewport. The older captures below retain the former header and icon.

| Page | Desktop | Narrow |
|---|---|---|
| Home | [desktop](screenshots/editorial-clay/home-desktop.png) | [narrow](screenshots/editorial-clay/home-mobile.png) |
| Projects | [desktop](screenshots/editorial-clay/projects-desktop.png) | [narrow](screenshots/editorial-clay/projects-mobile.png) |
| New episode | [desktop](screenshots/editorial-clay/new-episode-desktop.png) | [narrow](screenshots/editorial-clay/new-episode-mobile.png) |
| Edit episode details | [desktop](screenshots/editorial-clay/edit-details-desktop.png) | [narrow](screenshots/editorial-clay/edit-details-mobile.png) |
| Script studio | [desktop](screenshots/editorial-clay/script-desktop.png) | [narrow](screenshots/editorial-clay/script-mobile.png) |
| Render queue | [desktop](screenshots/editorial-clay/queue-desktop.png) | [narrow](screenshots/editorial-clay/queue-mobile.png) |
| Voices/audio | [desktop](screenshots/editorial-clay/audio-desktop.png) | [narrow](screenshots/editorial-clay/audio-mobile.png) |
| Playback/export | [desktop](screenshots/editorial-clay/playback-desktop.png) | [narrow](screenshots/editorial-clay/playback-mobile.png) |
| Local models | [desktop](screenshots/editorial-clay/models-desktop.png) | [narrow](screenshots/editorial-clay/models-mobile.png) |
| Settings/readiness | [desktop](screenshots/editorial-clay/settings-desktop.png) | [narrow](screenshots/editorial-clay/settings-mobile.png) |

The [mobile navigation capture](screenshots/editorial-clay/navigation-mobile.png) shows the drawer and its status. Episode setup reuses the New episode form with existing project data, as shown in the edit-details captures.

## Checks executed

| Check | Result |
|---|---|
| Baseline build, lint, UI SSR smoke, backend tests, Ruff before editing | Passed; 16 backend tests |
| Final `npm.cmd run build` | Passed; 1260 modules; Vite 4.5.14 |
| Final `npm.cmd run lint` | Passed |
| Final `npm.cmd run test:ui` | Passed; initial home SSR assertions |
| Vite watcher while `npm.cmd run build` rewrites `dist/` | Passed after excluding `dist/` from the development watcher; the Vite process stayed running. |
| `.venv\Scripts\python.exe -m pytest backend\tests -q --basetemp local-data\pytest-editorial` | Passed; 16 tests, one Starlette deprecation warning |
| `.venv\Scripts\ruff.exe check backend` | Passed |
| Local API readiness, model and voice discovery | Ollama, configured Qwen model, VoiceStudio, FFmpeg, and worker reported available; eight preset voices discovered. Review was initially unrecorded in the isolated test data directory. |
| Isolated personal-use review and real voice preview | Review recorded for checkpoint `0f5bbae4fc4800c98dbc544a87ecfa79510de2fb8222db30d12e5bfe9177df91` in `local-data/editorial-browser`; `POST /api/v1/voice-preview` returned HTTP 200, `audio/wav`, 144,282 bytes. |
| Visual inspection in VS Code integrated browser | Home, projects, episode setup, script, queue, audio, playback/export, models, and settings loaded at desktop and narrow panel widths. The narrow setup stacked its form and used the mobile header. The browser access host was unavailable, so this is visual inspection, not automated browser acceptance. |

## Remaining acceptance work

The browser's full create → edit → approve → render → seek → export path, keyboard-only and screen-reader audit, exact 390/768/1024/1440 viewport checks, offline-after-cache run, fresh Windows installation, human listening QA, and broader release gates in `docs/architecture/VOXGEN_LOCAL_FIRST_PRODUCT_TRANSFORMATION_PLAN.md` remain unverified. The earlier 30-turn 5:59 WAV/MP3 integration run is recorded separately in `docs/verification-report.md`; it predates this UI redesign. This branch is not a certified production release.

## Startup and rollback

From the repository root, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/dev.ps1` after the documented local dependencies are installed. Open `http://127.0.0.1:5173/local.html`. Use `-DataDir` to select a separate test data directory. The UI communicates only with the loopback VoxGen API; Ollama and VoiceStudio remain separate loopback services.

To roll back the interface, stop the local development stack and switch back to `feature/voxgen-local-first` at `7c405a1`; the redesign is isolated on `feature/editorial-clay-studio`. Existing SQLite data and generated audio were not migrated or deleted.

The design intentionally omits controls for unsupported project duplication, model installation, source ingestion, arbitrary model selection, advanced settings mutation, and an evaluation dashboard. Those require working backend contracts before a user-facing control can be added.
