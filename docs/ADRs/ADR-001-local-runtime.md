# ADR-001: Local runtime boundary

Status: accepted for local feature branch, 2026-12-02.

Keep the production Vercel files untouched. The local frontend uses FastAPI `/api/v1`; a distinct Python worker owns long operations. SQLite WAL and UUID-derived filesystem artifacts provide single-user persistence. Ollama and VoiceStudio are separate loopback-only services. Runtime model URLs are fixed loopback values with redirects disabled. The browser never calls model services. Local mode is not a public deployment architecture; remote exposure needs a separate review. Python 3.14 is available for development tests, but release targets Python 3.12 and needs validation on it.
