# OpsPilot

A modular AI operations platform. Module A, a support ticket triage copilot, is in development.

**Live demo:** <https://opspilot-d7s.pages.dev> (synthetic data). The API runs on free hosting
and sleeps when idle, so the first load can take about a minute.

**Status:** M5 (dashboard). You can sign in as a demo user, browse and filter 500 synthetic
tickets, classify one with a language model, correct its labels, stream a reply draft, send it
as written or edited, and see how triage is going on a dashboard, on desktop and mobile.
Neither classification accuracy nor draft quality has been measured yet. The full plan is in
[docs/PLAN.md](docs/PLAN.md).

## Layout

```mermaid
flowchart LR
    W[apps/web<br/>Angular shell] -- HTTP --> A[apps/api<br/>NestJS]
    W --> TW[libs/triage/web]
    W --> UI[libs/shared/ui]
    A --> TA[libs/triage/api<br/>tickets, tables, seed]
    A --> CORE[libs/shared/api-core<br/>config, auth, errors, logs]
    A --> DBL[libs/shared/db<br/>Drizzle client, core tables]
    TA --> LLM[libs/shared/llm<br/>router, providers, call log]
    LLM --> DBL
    LLM --> GEMINI[Gemini]
    TA --> DBL
    TA --> CORE
    TW --> TC[libs/triage/contracts]
    TA --> TC
    TC --> SC[libs/shared/contracts]
    DBL --> PG[(PostgreSQL)]
    GEN[tools/data-gen] --> LLM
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

Open http://localhost:4200 and continue as Agent. The dev server forwards `/api` to the API.

To classify tickets and draft replies, put a free `GEMINI_API_KEY`, `GROQ_API_KEY` or both in `.env`.
Everything else works without a key.

Set `JWT_SECRET` in `.env` to keep sessions across API restarts. This prints a suitable value:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Deployment

Free tiers only. The web app is at <https://opspilot-d7s.pages.dev>.

| Part | Host                     | Configured in              |
| ---- | ------------------------ | -------------------------- |
| Web  | Cloudflare Pages         | dashboard, see below       |
| API  | Render, free web service | [render.yaml](render.yaml) |
| DB   | Neon, free Postgres      | dashboard                  |

Both hosts deploy the `develop` branch. Secrets are typed into the host dashboards and are
never committed.

1. **Neon:** create a project and copy the direct connection string (connection pooling off).
   Set `sslmode=verify-full` in it.
2. **Render:** create a Blueprint from this repository and enter `DATABASE_URL` and at least
   one of `GEMINI_API_KEY` and `GROQ_API_KEY`. `JWT_SECRET` is generated. The build applies
   migrations, and seeds the demo data only while there are no tickets.
3. **Cloudflare Pages:** connect the repository with these settings.

    | Setting                   | Value                                                                             |
    | ------------------------- | --------------------------------------------------------------------------------- |
    | Build command             | `npx -y pnpm@12.25.1 install --frozen-lockfile && npx -y pnpm@12.25.1 deploy:web` |
    | Build output directory    | `dist/apps/web/browser`                                                           |
    | `NODE_VERSION`            | `24.15.0`                                                                         |
    | `SKIP_DEPENDENCY_INSTALL` | `1`                                                                               |
    | `API_URL`                 | the Render URL, such as `https://your-api.onrender.com`                           |

4. In Render, set `WEB_ORIGIN` to the Pages URL and redeploy.

No SPA fallback file is needed: Pages serves `index.html` for unknown paths as long as the
build has no `404.html`.

Free-tier limits, checked in December 2026 (check again before relying on them):

- Render: the API sleeps after 15 idle minutes and takes about a minute to wake; the web app
  says so while it waits. 750 instance hours and 5 GB of bandwidth a month.
- Neon: 100 compute hours, 1 GB of storage and 5 GB of transfer per project a month; compute
  sleeps after 5 idle minutes.
- Cloudflare Pages: 500 builds a month.

## API

Prefix `/api/v1`. Every route except health and sign-in needs `Authorization: Bearer <token>`.

| Method and path                    | Role   | Purpose                                          |
| ---------------------------------- | ------ | ------------------------------------------------ |
| `GET /health`                      | public | liveness                                         |
| `POST /auth/demo`                  | public | `{"role":"agent"}` or `"admin"`, returns JWT     |
| `GET /tickets`                     | agent  | filtered, sorted, paged list                     |
| `GET /tickets/:id`                 | agent  | by ID or key (`OPS-12`), with thread and draft   |
| `POST /tickets/:id/triage`         | agent  | classify the ticket with the model               |
| `PATCH /tickets/:id/triage`        | agent  | correct labels, or label by hand                 |
| `POST /tickets/:id/triage/approve` | agent  | accept the current labels                        |
| `POST /tickets/:id/drafts/stream`  | agent  | write a reply draft (server-sent events)         |
| `POST /drafts/:id/review`          | agent  | approve, edit or reject a draft                  |
| `POST /tickets/:id/replies`        | agent  | send a reply written without a draft             |
| `POST /tickets/:id/refine`         | agent  | fix spelling and grammar in a reply              |
| `POST /tickets/:id/attachments`    | agent  | upload an image or video for a reply             |
| `GET /attachments/:id`             | agent  | read an uploaded file                            |
| `GET /llm/quota`                   | agent  | today's model usage against the limits           |
| `GET /triage/overview`             | agent  | counts, routes and reply runway for open tickets |
| `POST /triage/autopilot`           | agent  | approve sure, non-urgent suggestions             |
| `POST /triage/autopilot/undo`      | agent  | take approvals back                              |
| `GET /stats/triage`                | agent  | dashboard numbers for a range of days            |
| `POST /tickets/:id/reopen`         | admin  | take a resolved ticket back to open              |

List parameters: `status`, `category`, `priority`, `team`, `q` (subject search),
`needsYou`, `approvedBy` (`agent`, `autopilot` or `any`), `confidenceMin` and
`confidenceMax` (whole percents), `page`,
`pageSize` (up to 100) and `sort` (`-createdAt` default, `createdAt`, `-priority`, `priority`).

`GET /stats/triage` takes `from` and `to` (`YYYY-MM-DD`, whole UTC days, both included, at most
366 days; the default is the last 90 days).

Errors always look like `{ "code", "message", "requestId", "details?" }`. Logs are JSON; each
request carries an `x-request-id`, which is echoed in the response. Request and response shapes
are Zod schemas in `libs/shared/contracts` and `libs/triage/contracts`.

Demo sign-in has no password by design: it only picks one of two demo accounts.

## Autopilot

The agent sets how sure the model must be (80 to 99%). Autopilot then approves the open
tickets that meet it. Urgent tickets and hand-labelled tickets are always left to a person,
and changing a label asks for approval again. First-reply times by priority are fixed in
`libs/triage/contracts` (`REPLY_MINUTES`).

## AI Lens

AI Lens underlines the words of a ticket that say how bad the problem is. The model picks
them while triaging (classify prompt v2). For tickets triaged without them, or when the
quoted words are not really in the message, a keyword rule picks instead (`quoteFor` in the
triage contracts).

## Dashboard

`/dashboard` shows the last 7, 30 or 90 days, drawn with Chart.js. The numbers come from
`GET /stats/triage`.

| Shown                    | How it is counted                                                       |
| ------------------------ | ----------------------------------------------------------------------- |
| Tickets per day          | arrived (`created_at`) and resolved (`resolved_at`)                     |
| By category, by priority | current labels of the tickets that arrived in the range                 |
| Override rate            | current model suggestions with at least one label changed by an agent   |
| Reply drafts             | AI drafts sent as written or edited first, and the average `edit_ratio` |
| AI calls                 | calls, failures, fallbacks, tokens, latency p50 and p95, by task        |

Seeded labels and replies typed without a draft are not a model's work, so they count in
neither the override rate nor the draft split. The web app offers no "reject", so a
"Rejected" share appears only if rejections were recorded through the API. Charts move only
when animations are set to "full" in Settings.

## Classification

```mermaid
flowchart LR
    T[POST /tickets/:id/triage] --> P[prompt classify/v1]
    P --> R[LLM router]
    R --> G[Gemini<br/>primary]
    R -. fallback .-> Q[Groq]
    R --> V{schema valid?}
    V -- yes --> S[(triage_results)]
    V -- no, after retry and fallback --> M[ticket: needs_manual]
    R --> L[(llm_calls)]
```

- `LLM_CLASSIFY` lists `provider:model` pairs, primary first. A provider without a key is
  skipped.
- Each provider gets at most one retry: after a timeout (15 s), a server or network error, a
  short rate limit, or output that fails validation (the retry says what was wrong). Then the
  next provider is tried.
- If all of them fail, a new ticket becomes `needs_manual` and the API answers 503. Labels are
  never guessed.
- Every attempt is one `llm_calls` row: provider, model, prompt version, tokens, latency,
  status. `LLM_DAILY_CALL_CAP` is counted from that table (UTC day).
- Ticket text is sent as delimited data, and the prompt says to ignore instructions inside it.
  This lowers the risk of prompt injection but does not remove it.
- A correction keeps the suggested value in `overrides`, as a feedback signal.
- Prompts are versioned files in `libs/triage/api/src/lib/prompts`; `PROMPT_CLASSIFY` picks
  one.

## Drafting

```mermaid
flowchart LR
    T[POST /tickets/:id/drafts/stream] --> P[prompt draft/v1]
    P --> R[LLM router]
    R --> Q[Groq<br/>primary]
    R -. fallback .-> G[Gemini]
    R -- tokens over SSE --> W[editor]
    W --> V[POST /drafts/:id/review]
    V -- approve or edit --> S[ticket resolved]
    V -- reject --> O[ticket stays open]
```

- The model sees the thread, a tone guide, a short list of fictional product facts and, when
  the ticket has them, its labels.
- "Refine" (`POST /tickets/:id/refine`) fixes spelling and grammar in the agent's text. Only the
  pieces of text go to the model, so formatting and files stay as they are.
- `LLM_DRAFT` lists the providers. Until the first piece of text arrives (10 s at most), a
  failure retries and falls back. After that the draft never changes model: the partial text
  is kept and marked `failed`. The whole reply has 60 s.
- Stop closes the request, which cancels the model call. No email goes out: "Send reply" adds
  the reply to the conversation and resolves the ticket.
- A review records the action, the final text and `edit_ratio` (edit distance over length).
- `llm_calls` also stores the time to the first token. A cancelled call is logged as `error`.
- `PROMPT_DRAFT` picks the prompt version.

### Ticket keys

Every ticket has a key such as `OPS-12`, numbered oldest first. The key in the ticket dialog
opens the ticket on its own page (`/triage/browse/OPS-12`), and search finds a ticket by key.

### Reply editor

The reply box is always open: write the reply, or let the AI draft it. It is a
rich editor built on TipTap: headings, text styles and colour, lists and action items, links,
tables, code blocks, quotes, coloured panels, a `/` insert menu, Markdown shortcuts, and
images and videos by button, paste or drag and drop.

- A reply is stored as a JSON document, never HTML. The API accepts only the known nodes and
  marks, `http(s)` and `mailto` links, and images or videos uploaded to that ticket.
- Files live in PostgreSQL to stay free: 2 MB an image, 8 MB a video, 10 files a ticket and
  `ATTACHMENTS_MAX_TOTAL_MB` (100) in all. The type is read from the file's content.
- Not built: mentions, status labels, expand sections, syntax colours and other file types.

### AI quota

Settings shows the calls and tokens used today for each model, and what is left, counted from
`llm_calls` (UTC day). `LLM_LIMITS` holds each model's daily limits.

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
| `data/dev.json`  | 20      | prompt examples and tuning |
| `data/eval.json` | 50      | reported numbers (from M7) |

A seeded script picks the labels first (stratified, with fixed shares of hard cases: mixed
issues, vague text, typos, angry but minor, prompt-injection attempts). A language model then
writes text for those labels. Output is validated with Zod, checked for near duplicates and
contact details, and committed.

Limits to keep in mind:

- Labels are what the generator asked for. The dev and eval sets were reviewed by hand.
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
