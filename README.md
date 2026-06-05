# AppCompiler — Natural Language → Validated App Schema

> A compiler for software generation: type a description, get a complete validated application schema with UI, API, database, and auth — ready to use.

**Reference:** [base44.com](https://base44.com)

---

## What It Does

You type:
> "Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics."

The system outputs a complete, validated app schema:
- **UI schema** — pages, components, layouts, navigation
- **API schema** — endpoints, methods, auth, validation rules
- **Database schema** — tables, columns, relations, indexes
- **Auth schema** — JWT config, role hierarchy, guards
- **Validation report** — cross-layer consistency checks + auto-repairs
- **Runtime artifacts** — SQL DDL, Prisma schema, Express stubs, React stubs

---

## Architecture — 5-Stage Compiler Pipeline

```
NL Input
   ↓
Stage 1: Intent Extractor       → app_name, entities, roles, features, ambiguities
   ↓
Stage 2: System Designer        → architecture, pages, flows, role_permissions
   ↓
Stage 3: Schema Generator       → DB + API + UI + Auth (parallel batches)
   ↓
Stage 4: Validation + Repair    → 7 cross-layer checks + auto-repair engine
   ↓
Stage 5: Refinement             → final LLM pass to resolve warnings
   ↓
Runtime Simulator               → SQL DDL, Prisma, Express routes, React pages
   ↓
Final Validated Bundle (JSON)
```

Single prompt approach = rejected. Every stage is isolated and validates the previous.

---

## Stage Details

### Stage 1 — Intent Extractor
Parses NL into structured JSON: `app_name`, `app_type`, `core_features[]`, `entities[]`, `roles[]`, `auth_required`, `payments_required`, `ambiguities[]`, `assumptions[]`

### Stage 2 — System Designer
Converts intent into app architecture: entities with fields+relations, pages, flows, role_permissions, premium_gates. Auto-adds User entity if auth required.

### Stage 3 — Schema Generator (4 sub-schemas)
- **DB Schema**: tables, columns, SQL types, indexes, foreign keys
- **API Schema**: REST endpoints with auth/roles/validation/request+response
- **UI Schema**: pages with components bound to real API endpoints
- **Auth Schema**: JWT config, role hierarchy, guards, rate limiting

DB + API run in parallel. UI + Auth run in a second parallel batch.

### Stage 4 — Validation + Repair Engine (CORE)
7 rule-based checks:
1. DB ↔ Design entity alignment → synthesizes missing tables
2. API ↔ DB field alignment → flags unknown fields
3. UI ↔ API binding alignment → re-binds to closest real endpoint
4. Role consistency → removes guards with undefined roles
5. Premium gates alignment → validates gate targets
6. Navigation ↔ Pages alignment → removes orphaned nav items
7. Missing auth endpoints → auto-adds `/auth/login`, `/auth/register`, `/auth/me`

If errors remain → LLM repair (targeted, not blind retry).

### Stage 5 — Refinement
Final LLM pass for remaining warnings. 45s timeout, graceful fallback.

### Runtime Simulator
Proves executability:
- SQL DDL (CREATE TABLE, indexes, foreign keys)
- Prisma Schema (ORM-ready)
- Express route stubs (with auth middleware)
- React page stubs (bound to routes/roles)
- Execution report: `executable: true/false`

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Backend | Node.js 22 + Express 5 |
| LLM | OpenRouter (free models) |
| LLM Client | OpenAI SDK (OpenRouter-compatible) |
| Frontend | React 19 + Vite 8 |
| Real-time | Server-Sent Events (SSE) |

---

## Setup

### Prerequisites
- Node.js 18+
- OpenRouter API key (free at [openrouter.ai](https://openrouter.ai))

### Install

```bash
git clone https://github.com/swathinadraj08/app-compiler
cd app-compiler
npm install
cd frontend && npm install && cd ..
```

### Configure

```bash
cp .env.example .env
# Edit .env:
# OPENROUTER_API_KEY=sk-or-v1-...
# OPENROUTER_MODEL=nvidia/nemotron-3-nano-30b-a3b:free
# USE_OPENROUTER=true
# PORT=3001
```

### Run

```bash
# Terminal 1 — Backend
npm start
# → http://localhost:3001

# Terminal 2 — Frontend
cd frontend && npm run dev
# → http://localhost:5173
```

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/generate` | Async generation → returns `job_id` |
| POST | `/generate/sync` | Synchronous generation |
| GET | `/jobs/:id` | Poll job result |
| GET | `/stream/:id` | SSE live progress stream |
| GET | `/download/:id/sql` | Download SQL DDL |
| GET | `/download/:id/prisma` | Download Prisma schema |
| GET | `/download/:id/api` | Download API schema JSON |
| GET | `/download/:id/full` | Download full output JSON |
| POST | `/evaluate` | Run evaluation dataset |

---

## Frontend — 10 Tabs

| Tab | Contents |
|-----|----------|
| Overview | Status, counts, features, roles, assumptions, metrics |
| Intent | Structured intent JSON |
| Design | Entity cards with fields, pages with role access |
| API | Endpoints color-coded by method, auth/premium badges |
| UI | Pages with components bound to endpoints |
| Database | Full DB schema |
| Auth | JWT config, role hierarchy, guards |
| Validation | Errors, warnings, auto-repairs applied |
| Runtime | SQL DDL, Prisma, Express stubs |
| Raw JSON | Full pipeline output |

---

## Evaluation Dataset

**10 real product prompts:**
CRM, E-commerce, Project management, SaaS invoicing, HR system, Food delivery, LMS, Real estate, Social media, Healthcare portal

**10 edge cases:**
Vague inputs, conflicting requirements, incomplete specs, overloaded scope, ambiguous roles, security gaps, technical jargon

**Metrics tracked:** success rate, executable rate, avg latency, avg cost, avg repairs, failure type breakdown

---

## Test Results (Confirmed Working)

```
Prompt: "Build a simple CRM with login and contacts"
Status:     success
Entities:   User, Contact
Pages:      /login, /contacts
Endpoints:  11
DB Tables:  2
Executable: true
Repairs:    0
Cost:       $0 (free model)
```

---

## Key Design Decisions

**Why multi-stage?** Single-prompt generation produces inconsistent, unvalidatable output. Stages give checkpoints where issues are caught before cascading.

**Why rule-based repair first?** Deterministic, instant, free. LLM repair only fires when rules can't handle the error.

**Why JSON mode enforcement?** Free models don't support `response_format: json_object` — we append strict JSON instructions to every system prompt.

**Why parallel schema generation?** DB + API are independent. Second batch (UI + Auth) runs after. Cuts Stage 3 latency ~40%.

**Cost vs quality:** `temperature: 0.1` for schemas (determinism), `0.2` for intent/UI. Free model = $0/request, ~99s latency. Paid model = ~$0.05, ~15s.
