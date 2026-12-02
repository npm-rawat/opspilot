# OpsPilot

A modular AI operations platform. Module A, a support ticket triage copilot, is in development.

**Status:** M0 (scaffold). There are no LLM calls, database schema or feature screens yet.
The full plan is in [docs/PLAN.md](docs/PLAN.md).

## Layout

```mermaid
flowchart LR
    W[apps/web<br/>Angular shell] -- HTTP --> A[apps/api<br/>NestJS]
    W --> TW[libs/triage/web]
    A --> TA[libs/triage/api]
    TW --> TC[libs/triage/contracts]
    TA --> TC
    W --> UI[libs/shared/ui]
    A --> CORE[libs/shared/api-core]
    A --> SC[libs/shared/contracts]
```

`libs/shared/llm` and `libs/shared/db` are empty skeletons. Postgres runs through Compose but
nothing connects to it yet.

Module boundaries are lint errors. The rules are in [eslint.boundaries.mjs](eslint.boundaries.mjs):
a module imports only itself and `shared`, and browser code never imports server code.

## Run locally

Needs Node 24.15+ and pnpm (the version is pinned in `package.json`). Docker is only needed for Postgres.

```sh
pnpm install
cp .env.example .env        # optional today: every API setting has a default
docker compose up -d        # Postgres only
pnpm dev                    # web on :4200, API on :3000
```

Health check: <http://localhost:3000/api/v1/health>. Logs are JSON; each request carries an
`x-request-id`, which is echoed in the response.

## Checks

```sh
pnpm format:check
pnpm lint
pnpm test
pnpm build
```

## Synthetic data

All data in this project is synthetic. Do not enter real data.
