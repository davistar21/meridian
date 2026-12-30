# Meridian

Election observers capture tamper-evident photo and video evidence without revealing who they are; civil society situation rooms turn those reports into corroborated incidents and court-ready evidence packs. Built for the #AI4Elections Hackathon and the 2027 Nigerian elections.

- Product: [docs/PRD.md](docs/PRD.md)
- How it works: [methodology](docs/methodology.md) · [privacy and security](docs/privacy-security.md) · [evaluation](docs/evaluation.md)
- Team plans: [setup](docs/setup.md) · [Noah](docs/noah.md) · [Demilade](docs/demilade.md)
- How we work: [CONTRIBUTING.md](CONTRIBUTING.md) · decisions in [docs/adr](docs/adr)

## Prerequisites

- Node 26 (see `.nvmrc`) and pnpm 12 (`npm i -g pnpm@12`)
- Docker Desktop
- Python 3.12 and uv (`python -m pip install --user uv`)

## Quick start

```powershell
pnpm install
Copy-Item apps/web/.env.example apps/web/.env.local
pnpm services:up
pnpm db:reset
cd workers/analysis; python -m uv sync; cd ../..
pnpm dev
```

Then open http://localhost:3000/api/health. It should say `"status":"ok"`.

Sign in as a seeded role in development (IDs are in `apps/web/src/server/db/seed/synthetic.ts`):

```
http://localhost:3000/api/dev/login?userId=00000000-0000-4000-8000-000000000003   (vetted analyst)
```

## Layout

| Path               | What                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `apps/web`         | Next.js: capture PWA, dashboard, and the API (`src/app/api` routes → `src/server` services) |
| `packages/core`    | Shared Zod contracts, enums and crypto helpers (client, server and verifier)                |
| `workers/analysis` | Python worker: liveness checks, transcription, classification                               |
| `tools/verifier`   | Offline evidence-pack verifier                                                              |
| `infra`            | Docker Compose for local services and deployment                                            |

## Scripts

| Command                                        | Does                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm dev`                                     | Start services, web app and worker                                |
| `pnpm services:up` / `services:down`           | Postgres + PostGIS, test Postgres, Azurite                        |
| `pnpm db:migrate` / `db:seed` / `db:reset`     | Schema and synthetic data                                         |
| `pnpm --filter @meridian/web db:generate`      | New migration after changing `src/server/db/schema`               |
| `pnpm lint` · `pnpm typecheck` · `pnpm format` | Checks                                                            |
| `pnpm test`                                    | Unit tests                                                        |
| `pnpm test:int`                                | Integration tests against the test database (needs `services:up`) |
| `pnpm test:worker`                             | Worker tests                                                      |
