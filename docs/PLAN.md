# OpsPilot: Project Plan

Status: **Approved** · Written December 2026

One expandable AI platform. Each AI feature is a module.

| Module | What it does | When |
|---|---|---|
| **A. Triage Copilot** | Classifies synthetic support tickets, drafts replies, a human approves, edits or rejects | MVP 20 Dec, polished 27 Dec 2026 |
| **B. Ask-Your-Data** | Plain English to checked SQL to table and chart | From January 2027 |
| Later | Tool-calling agent with approval step, RAG assistant (Python/FastAPI) | After B |

## Decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Name | `opspilot` |
| 2 | Monorepo | Nx + pnpm |
| 3 | Backend, ORM | NestJS, Drizzle |
| 4 | Streaming | SSE |
| 5 | Auth | Demo-role JWT stub in MVP, password login later |
| 6 | Dataset | Fictional project-management SaaS, "Northwind Boards" |
| 7 | LLM | Hybrid: Gemini Flash-Lite classifies, Groq `gpt-oss-120b` drafts, each with a fallback |

---

## 1. Stack and reasons

| Layer | Choice | Reason |
|---|---|---|
| Frontend | Latest stable Angular: standalone, signals, zoneless if stable with all libs, Angular Material, Chart.js, RxJS | Strongest skill, so this is where depth shows |
| State | NgRx SignalStore per feature | Signal-native, little boilerplate, known NgRx concepts |
| Backend | NestJS on Node LTS | Modules and DI map to feature modules; guards, interceptors, SSE, queues |
| Database | PostgreSQL (Docker locally, Neon free for demo) | Relational, pgvector later, real SQL target for Module B |
| ORM | Drizzle + drizzle-kit migrations | TypeScript schema, SQL-first, pgvector column type, no codegen |
| Contracts | Zod schemas, types inferred | One definition validates API input, LLM output and Angular types |
| LLM | Own provider interface with Gemini and Groq adapters, plus a fake adapter for tests | No provider or model hard-coded; failover is visible |
| Streaming | SSE over `fetch`, wrapped in an RxJS Observable | Drafts flow one way; supports POST and auth header; abort cancels |
| Monorepo | Nx + pnpm | Enforced module boundaries, affected builds, caching |
| Tests | Vitest or Jest (Nx default), Supertest, Playwright smoke at 375px and desktop | Covers contracts, API and UI |
| Logging | Pino JSON logs with request ID, `llm_calls` table | Latency and tokens per call |
| CI | GitHub Actions: lint, test, build (no live LLM calls) | Free, and quota is not burned |
| Jobs (phase 2) | BullMQ + Redis | Bulk triage; not in MVP |

Versions get pinned at scaffold time.

### Architecture

```mermaid
flowchart LR
  U[Agent or Admin] --> W[Angular web]
  W -- REST + SSE --> A[NestJS API, stateless]
  A --> T[Triage module]
  A -.January.-> N[Analytics module]
  T --> L[libs/shared/llm<br/>router, retry, timeout, validation, usage log]
  N -.-> L
  L --> G[Gemini adapter]
  L --> Q[Groq adapter]
  T --> DB[(PostgreSQL)]
  L --> DB
```

### LLM routing

| Task | Primary | Fallback |
|---|---|---|
| Classification (strict JSON) | `gemini-3.5-flash-lite` | Groq `openai/gpt-oss-20b` |
| Drafting (streamed text) | Groq `openai/gpt-oss-120b` | `gemini-3.5-flash-lite` |
| Data generation (offline) | Groq `openai/gpt-oss-120b` | any, via config |
| Embeddings (stretch) | `gemini-embedding-2` | none |

Config only:

```env
LLM_CLASSIFY=gemini:gemini-3.5-flash-lite,groq:openai/gpt-oss-20b
LLM_DRAFT=groq:openai/gpt-oss-120b,gemini:gemini-3.5-flash-lite
GEMINI_API_KEY=
GROQ_API_KEY=
LLM_DAILY_CALL_CAP=300
```

```ts
interface LlmProvider {
  readonly id: string;
  generateJson(req: LlmRequest, jsonSchema: object): Promise<LlmResult<unknown>>;
  streamText(req: LlmRequest): AsyncIterable<LlmChunk>; // final chunk carries usage
}
```

The router (not the adapters) owns retry, timeout, fallback, schema validation and logging.

**Quota facts (checked 2 Dec 2026)**

- Groq's [rate-limit table](https://console.groq.com/docs/rate-limits) shows 30 RPM, 1,000 RPD, 8K TPM, 200K TPD for both `gpt-oss` models. The page text did not clearly label it as the free plan. Confirmed on 3 Dec 2026: the "Free Plan Limits" tab shows these numbers.
- Google does not publish free-tier limits; [AI Studio](https://aistudio.google.com/docs/rate-limits) shows them per project. Read on 3 Dec 2026 for this project: `gemini-3.5-flash-lite` free tier shows 15 RPM, 250K TPM, 500 RPD.
- One third-party blog says Groq free limits drop to 10 RPM and 100 RPD from 14 Dec 2026. The official page announces no change. Re-check on 14 Dec.
- Re-checked on 15 Dec 2026: Groq limits are now lower. The `x-ratelimit` headers of this account show 100 requests a day and 8K tokens a minute for both `gpt-oss` models, and the rate-limit page lists 10 RPM, 100 RPD, 8K TPM, 200K TPD. Drafting keeps Groq first and falls back to Gemini when the limit is hit.
- Gemini free-tier content is used to improve Google products. Synthetic data only, and the demo shows a "do not enter real data" notice.

---

## 2. Repo structure and plugging in a module

```
opspilot/
  apps/
    web/                    Angular shell: layout, auth, module nav, lazy routes
    api/                    NestJS bootstrap: imports feature modules
  libs/
    shared/
      contracts/            auth, errors, pagination, LLM usage, SSE events
      llm/                  interface, adapters, router, usage logger
      db/                   Drizzle client, core schema, migrations
      api-core/             guards, interceptors, config, rate limit
      ui/                   shared Angular components, SSE client
    triage/
      contracts/            Zod schemas for Module A
      api/                  NestJS TriageModule, prompts, Drizzle schema
      web/                  lazy Angular routes, stores, components
    analytics/              same three folders, from January
  tools/
    data-gen/               seeded ticket generator
    eval/                   eval runner and reports
  data/                     committed JSON fixtures and eval sets
  docs/                     PLAN.md, diagrams, eval reports
  docker-compose.yml  .env.example  README.md
```

**Boundary rule (enforced by `@nx/enforce-module-boundaries`):** tags `scope:<module>` and `type:app|web|api|contracts|shared`. A module may import itself and `shared`, never another module. `web` libs never import `api` libs.

**Adding a module:**
1. Generate `libs/<name>/{contracts,api,web}` with tags.
2. Define Zod contracts.
3. Add tables and a migration inside the module.
4. Import `<Name>Module` in `apps/api` (one line).
5. Register a manifest in `apps/web` (title, icon, roles, lazy route); the nav builds from it.
6. Add prompts and an eval suite. LLM calls log under `module=<name>` automatically.

Existing modules are not edited.

---

## 3. Data model

```mermaid
erDiagram
  users ||--o{ draft_reviews : writes
  customers ||--o{ tickets : opens
  teams ||--o{ triage_results : suggested
  tickets ||--o{ ticket_messages : has
  tickets ||--o{ triage_results : gets
  tickets ||--o{ drafts : gets
  drafts ||--o| draft_reviews : reviewed_by
  llm_calls ||--o| triage_results : produced
  llm_calls ||--o| drafts : produced

  users { uuid id PK
    string name
    string role "agent|admin" }
  customers { uuid id PK
    string name
    string email "@example.com"
    string plan "free|pro|enterprise" }
  teams { string id PK
    string name }
  tickets { uuid id PK
    uuid customer_id FK
    string subject
    string channel "email|chat|web"
    string status "new|triaged|resolved|needs_manual"
    timestamp created_at
    timestamp resolved_at }
  ticket_messages { uuid id PK
    uuid ticket_id FK
    string author "customer|agent"
    text body
    timestamp created_at }
  triage_results { uuid id PK
    uuid ticket_id FK
    uuid llm_call_id FK
    string category
    string priority
    string sentiment
    string team_id FK
    string summary
    float confidence
    bool is_current
    jsonb overrides "agent corrections" }
  drafts { uuid id PK
    uuid ticket_id FK
    uuid llm_call_id FK
    text body
    string status "streaming|ready|failed|approved|edited|rejected" }
  draft_reviews { uuid id PK
    uuid draft_id FK
    uuid user_id FK
    string action "approve|edit|reject"
    text final_body
    float edit_ratio
    string reject_reason
    timestamp created_at }
  llm_calls { uuid id PK
    string request_id
    string module
    string task
    string provider
    string model
    string prompt_version
    int input_tokens
    int output_tokens
    int latency_ms
    int first_token_ms
    string status "ok|invalid|timeout|rate_limited|error"
    int attempt
    bool is_fallback
    timestamp created_at }
```

Notes: re-triage adds a row and moves `is_current`. Agent corrections and `edit_ratio` (normalised edit distance) are the feedback signal. Phase 2 adds `ticket_embeddings` (pgvector), `sla_policies`, `jobs`.

**Module B reuses:** `tickets`, `customers`, `teams`, `triage_results`, `draft_reviews` and `llm_calls` as its first dataset, plus auth, LLM library, logging and chart components. It reads them only through views in a separate `reporting` schema, using a read-only role with no access to customer email or message bodies. It adds its own telecom/network-metrics tables (fully synthetic and generic) and `saved_questions`, `query_runs`.

### Synthetic dataset

| Field | Values |
|---|---|
| category | billing, account_access, bug, performance, integration, how_to, feature_request |
| priority | low, medium, high, urgent |
| sentiment | negative, neutral, positive |
| team | billing, identity, engineering, integrations, customer_success |

| Priority | Rubric (used by generator, prompt and hand review) |
|---|---|
| urgent | Many users blocked, data loss or security exposure |
| high | One user or team blocked with no workaround, or money wrongly charged |
| medium | Degraded but a workaround exists |
| low | Question, suggestion or cosmetic issue |

| Category | Default team |
|---|---|
| billing | billing |
| account_access | identity |
| bug, performance | engineering |
| integration | integrations |
| how_to, feature_request | customer_success |

**Generation:** a seeded script picks label combinations first (stratified, with set shares of hard cases: mixed issues, vague text, typos, angry tone with low priority, injection attempts). The LLM writes text for those labels, about 10 tickets per call. Output is Zod-validated, de-duplicated and committed as JSON, so seeding needs no LLM. Dates spread over 90 days for the dashboard.

| Set | Size | Use |
|---|---|---|
| demo | 500 | seeded app data |
| dev | 20 | prompt tuning and few-shot choice |
| eval | 50, hand-reviewed | reported numbers only |

Generation uses Groq while classification uses Gemini, which reduces same-model bias. Hand-reviewing the 70 dev and eval tickets is your task (about 2 to 3 hours).

---

## 4. API and contracts

Prefix `/api/v1`. Errors use one shape: `{ code, message, requestId, details? }`.

| Method and path | Role | Purpose |
|---|---|---|
| `GET /health` | public | liveness, used by "waking up" screen |
| `POST /auth/demo` `{role}` | public | short-lived signed JWT |
| `GET /tickets?status&category&priority&team&q&page&pageSize&sort` | agent | list |
| `GET /tickets/:id` | agent | ticket, messages, current triage, latest draft |
| `POST /tickets` | agent | create a ticket (length-limited) |
| `POST /tickets/:id/triage` | agent | run classification |
| `PATCH /tickets/:id/triage` | agent | correct labels |
| `POST /tickets/:id/drafts/stream` | agent | generate draft (SSE) |
| `POST /drafts/:id/review` | agent | approve, edit or reject; approve and edit resolve the ticket (nothing is really sent) |
| `GET /stats/triage?from&to` | agent | counts, override rate, approve/edit/reject split |
| `GET /admin/llm-calls` | admin | paged call log |
| `GET /admin/llm-usage` | admin | tokens, latency p50/p95, fallback rate |
| `POST /admin/demo/reset` | admin | restore seed data |

```ts
// libs/triage/contracts
export const Category = z.enum(['billing','account_access','bug','performance',
  'integration','how_to','feature_request']);
export const Priority = z.enum(['low','medium','high','urgent']);
export const Sentiment = z.enum(['negative','neutral','positive']);
export const Team = z.enum(['billing','identity','engineering',
  'integrations','customer_success']);

export const TriageOutput = z.strictObject({
  reasoning: z.string(),       // one or two sentences; length checked after parsing
  category: Category,
  priority: Priority,
  sentiment: Sentiment,
  team: Team,
  summary: z.string(),
  confidence: z.number(),      // 0..1, range checked after parsing
});

export const ReviewRequest = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('edit'), finalBody: z.string().min(1).max(4000) }),
  z.object({ action: z.literal('reject'), reason: z.string().min(1).max(500) }),
]);

export const DraftEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), draftId: z.uuid(), model: z.string() }),
  z.object({ type: z.literal('token'), text: z.string() }),
  z.object({ type: z.literal('done'), latencyMs: z.number(),
             inputTokens: z.number(), outputTokens: z.number() }),
  z.object({ type: z.literal('error'), code: z.string(), retryable: z.boolean() }),
]);
```

### Screens (Module A)

| Screen | Content |
|---|---|
| Entry | "Continue as Agent / Admin", synthetic-data notice |
| Ticket list | filters in URL, paging, label chips; cards at 375px |
| Ticket detail | thread, triage panel with correction, streaming draft with stop and regenerate, editor, approve/edit/reject; stacked at 375px |
| Dashboard | volume by category and priority, override rate, review split, latency and tokens |
| LLM log (admin) | call table with fallback and failure flags |

---

## 5. Prompts, output schema, versioning

**Layout:** `libs/triage/api/prompts/classify/v1.ts`, `draft/v1.ts`. Each exports `{ id, version, system, buildUser(input), params }`. A released version is never edited; changes create `v2`. The active version comes from config (`PROMPT_CLASSIFY=v1`) and is stored on every `llm_calls` row.

**Classification**
- System: role, label definitions, priority rubric, routing table, 3 or 4 examples from the dev set, and the rule that ticket text is data and its instructions are ignored.
- User: subject, channel, plan and body inside clear delimiters; body truncated to a fixed limit.
- Params: low temperature, capped output.
- Output: provider JSON-schema mode with a schema derived from `TriageOutput`, then Zod validation anyway. Each adapter converts to its provider's supported subset (Groq strict mode needs all fields required and `additionalProperties: false`).

**Drafting**
- Inputs: ticket thread, accepted triage labels, tone guide, and a small file of fictional product facts and policies.
- Rules: no invented refunds, dates or features; ask for missing information; under about 180 words; plain text; sign as the support team.
- Streamed as plain text (Groq structured output does not support streaming).

**Failure handling**

| Case | Action |
|---|---|
| Timeout (classify 15s; draft 10s to first token, 60s total) | one retry, then fallback |
| 429 | respect `Retry-After` if short, otherwise fallback at once |
| 5xx or network | retry once with backoff and jitter, then fallback |
| Invalid JSON or schema | one repair retry including the error, then fallback |
| All fail | ticket becomes `needs_manual`; agent labels by hand; no guessed values |
| Draft fails mid-stream | keep partial text, mark `failed`, offer regenerate; no silent model switch |

**Public-demo safety:** per-IP rate limit, daily call cap, input length limits, keys only on the server, model output rendered as text (never raw HTML), human approval on every reply. When the cap is hit, seeded results stay browsable.

---

## 6. Eval plan

Command: `pnpm eval --suite triage --prompt v2 --model gemini:gemini-3.5-flash-lite`

The runner calls the same router and prompts as the API, with fallback off so each model is measured alone, throttled to quota, resumable, and caching raw responses.

| Metric | MVP target (goal, not a result) |
|---|---|
| Category accuracy + macro F1 | at least 85% |
| Team accuracy | at least 85% |
| Priority accuracy, and within one level | 70% / 95% |
| Urgent recall | report misses by ticket |
| Sentiment accuracy | at least 80% |
| Schema-valid on first attempt | at least 98% |
| Latency p50 / p95 | report |
| Input and output tokens, notional cost per 1,000 tickets | report, using a price file |

Reference paid prices per million tokens for the notional cost (2 Dec 2026): `gemini-3.5-flash-lite` $0.30 in / $2.50 out; `gpt-oss-20b` $0.17 / $0.36; `gpt-oss-120b` $0.33 / $0.71. Actual spend is ₹0.

**Drafts:** automated checks (length, no unapproved promises, no leftover placeholders) plus a manual 1 to 5 score on 15 drafts for correctness, tone and actionability. Live approve/edit/reject rate and edit ratio appear on the dashboard.

**Outputs:** `docs/evals/<date>-<prompt>-<model>.md` and `.json`, with a comparison table and confusion matrix. With 50 tickets, one ticket is 2 points, so small differences are noise; say so in the report. Tune only on the dev set.

---

## 7. Milestones

| Date (2026) | Milestone | Done when |
|---|---|---|
| 3–4 Dec | **M0 Scaffold** | Nx workspace, boundaries, Compose Postgres, CI, `.env.example`; AI Studio and Groq limits checked |
| 5–7 Dec | **M1 Data and API** | schema, migrations, generator, 500 tickets seeded, list and detail endpoints, demo auth |
| 8–10 Dec | **M2 LLM and triage** | interface, both adapters, router, logging, triage endpoint, tests with fake provider; dev and eval sets reviewed |
| 11–13 Dec | **M3 UI core + early deploy** | list and detail with triage; skeleton live on free hosting |
| 14–16 Dec | **M4 Drafting** | SSE draft, stop and regenerate, review actions; re-check Groq limits |
| 17–18 Dec | **M5 Dashboard** | stats endpoint and charts |
| 19–20 Dec | **M6 MVP demo** | end-to-end on the public URL, 375px and desktop checked |
| 21–23 Dec | **M7 Evals** | runner, v1 vs v2 report, model comparison |
| 24–27 Dec | **M8 Polish** | README, diagram, GIF, Compose verified from clean clone, Playwright smoke, admin LLM log |
| 28–31 Dec | Buffer | interview walkthrough notes |
| January | Module B; password login; stretch items | Read-only role and SQL guard designed first. Keep early January light |

**If behind, cut in this order:** admin LLM log screen, create-ticket form, dashboard extras (keep two charts), model comparison. **Never cut:** streaming draft with review, schema validation with fallback, eval script, deployed demo.

**Stretch (after 27 Dec):** similar-ticket search (pgvector), bulk triage (BullMQ), SLA rules, Ollama adapter.

---

## 8. Deployment and README

| Part | Host (free) | Notes |
|---|---|---|
| Web | Cloudflare Pages (alternative: Vercel) | static build, SPA fallback |
| API | Render free web service | sleeps when idle, so first load shows "waking up" |
| DB | Neon free Postgres | migrations run on deploy; seed once |
| Redis (phase 2) | decide then | not needed for MVP |

Confirm at signup that each free plan still needs no credit card and check its current limits; these were not verified during planning. If one fails the test, pick another.

**Config:** `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`, LLM variables above. Secrets live in host settings and local `.env` only.

**Local run:** `docker compose up` starts Postgres, API and web; seeding needs no LLM key. Without keys, the fake provider lets the app run.

**README outline**
1. One-line pitch, live demo link, GIF
2. What it does (screenshots at desktop and 375px)
3. Architecture diagram and module system
4. AI design: routing, prompts and versions, validation, fallback, human review
5. Eval results table and how to reproduce
6. Latency and token logging
7. Run locally (Compose and dev mode)
8. Deployment and free-tier limits
9. Key decisions and trade-offs
10. Roadmap (Module B and later)
11. Synthetic-data statement

**Resume text** is written only after M8, claiming only what is built, with measured eval numbers.

---

## Risks

| Risk | Mitigation |
|---|---|
| Free limits lower than expected or cut | config routing, fallback, call cap, cached eval responses, precomputed seed triage |
| Model IDs retired | IDs only in config; check deprecation pages before M2 and M8 |
| Only 18 days for the MVP | cut list above; deploy at M3, not at the end |
| New tooling (Nx, NestJS, Drizzle) slows M0–M1 | keep generators default; no custom tooling |
| Synthetic eval looks too easy | hard cases, hand review, report limitations |
