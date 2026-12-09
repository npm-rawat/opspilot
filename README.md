# OpsPilot

A modular AI operations platform. Module A, a support ticket triage copilot, is in development.

**Status:** M1 (data and API). The database, 500 seeded synthetic tickets, demo sign-in and
the ticket list and detail endpoints work. The API makes no LLM calls yet, and there are no
feature screens. The full plan is in [docs/PLAN.md](docs/PLAN.md).

## Layout

```mermaid
flowchart LR
    W[apps/web<br/>Angular shell] -- HTTP --> A[apps/api<br/>NestJS]
    W --> TW[libs/triage/web]
    W --> UI[libs/shared/ui]
    A --> TA[libs/triage/api<br/>tickets, tables, seed]
    A --> CORE[libs/shared/api-core<br/>config, auth, errors, logs]
    A --> DBL[libs/shared/db<br/>Drizzle client, core tables]
    TA --> DBL
    TA --> CORE
    TW --> TC[libs/triage/contracts]
    TA --> TC
    TC --> SC[libs/shared/contracts]
    DBL --> PG[(PostgreSQL)]
    GEN[tools/data-gen] --> LLM[libs/shared/llm<br/>provider interface]
    GEN --> TC
    LLM --> GROQ[Groq]
    GEN --> DATA[data/*.json]
    DATA -- pnpm db:seed --> PG
```

Module boundaries are lint errors. The rules are in [eslint.boundaries.mjs](eslint.boundaries.mjs):
a module imports only itself and `shared`, and browser code never imports server code.

## Run locally

Needs Node 24.15+, pnpm (the version is pinned in `package.json`) and PostgreSQL 17, either
through Docker Compose or installed natively with the role and database from `.env.example`.

```sh
pnpm install
cp .env.example .env        # every API setting has a local default
docker compose up -d        # Postgres only; skip with a native Postgres
pnpm db:migrate
pnpm db:seed                # 500 tickets from data/demo.json, no LLM key needed
pnpm dev                    # web on :4200, API on :3000
```

Set `JWT_SECRET` in `.env` to keep sessions across API restarts. This prints a suitable value:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## API

Prefix `/api/v1`. Every route except health and sign-in needs `Authorization: Bearer <token>`.

| Method and path    | Role   | Purpose                                      |
| ------------------ | ------ | -------------------------------------------- |
| `GET /health`      | public | liveness                                     |
| `POST /auth/demo`  | public | `{"role":"agent"}` or `"admin"`, returns JWT |
| `GET /tickets`     | agent  | filtered, sorted, paged list                 |
| `GET /tickets/:id` | agent  | ticket, messages, current triage, last draft |

List parameters: `status`, `category`, `priority`, `team`, `q` (subject search), `page`,
`pageSize` (up to 100) and `sort` (`-createdAt` default, `createdAt`, `-priority`, `priority`).

Errors always look like `{ "code", "message", "requestId", "details?" }`. Logs are JSON; each
request carries an `x-request-id`, which is echoed in the response. Request and response shapes
are Zod schemas in `libs/shared/contracts` and `libs/triage/contracts`.

Demo sign-in has no password by design: it only picks one of two demo accounts.

## Database

Drizzle schemas, with SQL migrations kept by whoever owns the tables:

| Owner             | Tables                                                                    |
| ----------------- | ------------------------------------------------------------------------- |
| `libs/shared/db`  | `users`, `customers`, `teams`, `llm_calls`                                |
| `libs/triage/api` | `tickets`, `ticket_messages`, `triage_results`, `drafts`, `draft_reviews` |

After a schema change run `pnpm db:generate`, then `pnpm db:migrate`. `pnpm db:seed` replaces
the demo data and can be repeated.

## Synthetic data

All data in this project is synthetic: a fictional product ("Northwind Boards"), made-up
customers on `example.com`. Do not enter real data.

| File             | Tickets | Use                        |
| ---------------- | ------- | -------------------------- |
| `data/demo.json` | 500     | seeded application data    |
| `data/dev.json`  | 20      | prompt tuning (from M2)    |
| `data/eval.json` | 50      | reported numbers (from M7) |

A seeded script picks the labels first (stratified, with fixed shares of hard cases: mixed
issues, vague text, typos, angry but minor, prompt-injection attempts). A language model then
writes text for those labels. Output is validated with Zod, checked for near duplicates and
contact details, and committed.

Limits to keep in mind:

- Labels are what the generator asked for. The dev and eval sets are **not hand-reviewed yet**.
- Labels shown on seeded tickets are those generator labels, not model predictions, so they
  have no confidence score and no LLM call behind them.
- Resolved demo tickets contain only the customer's message.

To regenerate (needs `GROQ_API_KEY`; the committed files make this optional):

```sh
pnpm data:generate          # throttled to the free quota; run again to resume
```

The model comes from `LLM_DATAGEN`. Each call's latency and token counts are appended to
`tmp/data-gen/llm-calls.jsonl`.

## Branches

Work flows `feature branch` → `develop` → `testing` → `staging`, each step by pull request. `develop`, `testing` and `staging` are protected: no direct pushes, no force pushes, and CI must pass. `main` is the default branch.

## Checks

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test                   # API tests run on in-memory Postgres (PGlite)
pnpm build
```

CI runs these without any provider key. A second job starts Postgres from
`docker-compose.yml`, runs the migrations and seed, and smoke-tests the built API
(`pnpm db:smoke`).
