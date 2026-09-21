# Kotha

AI speech-enhancement platform: remove noise from speech (upload, record, or live), chat with voice messages, and use AI tools (transcription, assistant, quality score).

**Course:** Mobile Computing (8th semester) - requirements: mobile app, JSON parsing, REST API, backend.

## Architecture (short)
```
Web (Next.js) / Mobile (React Native)
        |  REST + WebSocket
   Backend (NestJS) --- PostgreSQL, Redis, File storage
        |  internal HTTP / WebSocket
   ML Service (FastAPI + DPDFNet/ONNX Runtime, CPU) -> enhancement, transcription, quality score
```
Details: `PROJECT.md` §2.

## Quick start
```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
# see CLAUDE.md for all commands
```

## Docs
| File | What it is |
|---|---|
| `CLAUDE.md` | Rules for Claude Code |
| `PROJECT.md` | Everything: requirements, design, API, database, roadmap, ML plan, decision log (see its own table of contents) |
