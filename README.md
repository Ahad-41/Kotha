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
Details: `docs/02-DESIGN.md`.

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
| `docs/01-REQUIREMENTS.md` | Requirements (functional and non-functional) |
| `docs/02-DESIGN.md` | Architecture and design |
| `docs/03-API.md` | REST and WebSocket contract |
| `docs/04-DATABASE.md` | Database schema |
| `docs/05-ROADMAP.md` | Phases and task checklist |
| `docs/06-ML-PLAN.md` | DPDFNet model, Phase 0 checks, fine-tuning plan |
| `docs/07-DECISIONS.md` | Decision log |
| `docs/00-START-HERE.md` | **Start here**: plan on one page, day-1 steps, prompts |
| `docs/prompts/` | Ready prompts for Claude Code |
| `ml-training/README.md` | Phase 0: test DPDFNet on your PC and VPS |

## License
Project code: choose later. Note model licenses in `docs/06-ML-PLAN.md` (DPDFNet is Apache-2.0).
