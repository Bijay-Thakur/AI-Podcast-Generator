# Migration map

| Baseline | Local replacement | Preservation |
|---|---|---|
| `api/generate-script.ts`, `api/refine-script.ts` | FastAPI outline/draft jobs through Ollama | Leave serverless files for current production deployment |
| `api/generate-voice.ts` | Worker + VoiceStudio speech adapter | Leave remote handler untouched |
| `lib/backendApi.ts`, `lib/podcast-api.ts` | Typed `/api/v1` client and durable job state | Retain Git history for rollback |
| `ScriptEditor.tsx`, `PodcastGenerator.tsx`, `PodcastAssistant.tsx` | Local project studio | Preserve reusable assets and design language |
| Browser storage | SQLite metadata + managed filesystem | Do not clear existing browser data; import needs separate migration design |
| `vite.config.ts` | Local dev proxy to port 8000 | `vercel.json` untouched |

The new SQLite layout is additive; migration snapshots precede schema changes. No existing local database was found in this workspace.
Superseded paid-provider setup and troubleshooting guides are retained under `docs/legacy/`.
