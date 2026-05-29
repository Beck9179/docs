# AI Workforce — PRD

## Problem statement (original)
> I want to build a fully automated workflow system using nothing but AIs.
> I have zero cost to start up plan. I want them to have memory to memorize
> what customers like, doing jobs (freelance writing, data management) and
> a fully automated system: I get the jobs, they do the jobs, they learn
> from their jobs, and they get paid for their jobs.

## User choices captured
- Marketplace strategy: **Hybrid** — Remotive.io public job feed + manual operator-posted jobs + client portal
- LLM provider: **Emergent Universal Key** — Claude Sonnet 4.6 (writer) + Gemini 3 Flash (data)
- Memory: **Semantic-style memory** stored in MongoDB, injected as system-prompt context
- Payments: **Stripe Checkout** (test mode key `sk_test_emergent`)
- Auth: **Emergent Google OAuth**

## Architecture
- **Backend**: FastAPI + Motor (Mongo) + emergentintegrations (LLM + Stripe)
- **Frontend**: React 19 + Tailwind + shadcn UI + react-router 7 + lucide-react + sonner
- **DB collections**: `users`, `user_sessions`, `agents`, `jobs`, `client_memories`, `payment_transactions`
- **Design**: Swiss/Brutalist, Outfit + IBM Plex Sans, electric-blue accents, sharp corners

## What's implemented (2026-05-29)
### Backend (`/app/backend/server.py`)
- Emergent OAuth: `POST /api/auth/session`, `GET /api/auth/me`, `POST /api/auth/logout`
- Agents: `GET /api/agents`, `GET /api/agents/{id}` (Aria + Dax seeded)
- Job feed: `GET /api/feed/remotive` (live Remotive public API)
- Operator jobs: `POST/GET /api/jobs`, `GET /api/jobs/{id}`
- AI execution: `POST /api/jobs/{id}/process` (auto-routes to Aria or Dax, real LLM call)
- Approval + learning: `POST /api/jobs/{id}/accept` (stores feedback as client memory)
- Client memory: `GET/POST/DELETE /api/memories`
- Client portal: `POST/GET /api/portal/jobs/...` (public)
- Stats: `GET /api/stats/overview`
- Stripe: `POST /api/payments/checkout/session`, `GET /api/payments/checkout/status/{id}`, `POST /api/webhook/stripe`

### Frontend
- `/login` — Google one-click sign-in (Swiss split-screen)
- `/dashboard` — Control Room (ticker, stats grid, agent cards, recent jobs)
- `/jobs` — Job Inbox + Live Feed (Remotive cards, import-to-AI button, manual posting modal)
- `/jobs/:id` — Brief / AI Deliverable / Approve & Teach memory capture
- `/agents` — Agent roster with stats
- `/memories` — Per-client memory ledger
- `/portal` (public) — Bento marketing + brief form
- `/portal/job/:id` (public) — Status + draft preview + Stripe checkout
- `/portal/success` — Polling payment confirmation

## Personas
- **Operator** (you, the founder running the AI workforce) — needs revenue dashboard, control over agents
- **Client** (someone buying AI work) — needs to brief, preview, pay

## Backlog
### P0 (close to MVP)
- True vector embeddings for memory (OpenAI text-embed-3-small + cosine search) — currently using LLM-prompt injection of all client memories
- Email notification to operator when client posts a portal job (Resend integration)

### P1
- Auto-process portal jobs in background (currently operator must manually trigger /process)
- More agents (designer, translator, researcher)
- Per-client invoice history page
- File upload support for jobs (data CSVs, images)

### P2
- Public landing/marketing site separate from the operator login
- API key support for clients to programmatically post jobs
- Slack/Telegram delivery of completed drafts
- A/B brand-voice experiments per client (memory variants)

## Test credentials
See `/app/memory/test_credentials.md` (Emergent OAuth — sessions are seeded directly in Mongo).
