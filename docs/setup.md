# Setup checklist (owner: you)

Goal: by the end of **29 Nov**, Noah and Demilade can clone the repo, run one command, and ship a tested backend feature through CI without asking you anything.

Work top to bottom. Sections marked **Blocking** must land first; **Day 2** items can follow while they're already building.

---

## Definition of done

- [ ] `pnpm i && pnpm dev` starts Postgres + PostGIS, Azurite, the Next.js app and the worker
- [ ] `pnpm db:migrate && pnpm db:seed` creates the schema, synthetic geography and users, the six demo incidents/reports/reviews, and uploads their sample media (synthetic pictures and clips from `apps/web/scripts/demo-media`, each labelled as synthetic) when `BLOB_CONNECTION_STRING` is set
- [ ] `GET /api/health` returns 200 and reports database and blob status
- [ ] A sample endpoint (`GET /api/geo/wards`) goes route → `server/` service → database, with a unit test and an integration test
- [ ] A sample job goes API → `jobs` table → Python worker → result written back
- [ ] `pnpm test`, `pnpm lint`, `pnpm typecheck` pass locally and in CI
- [ ] A PR can't merge into `main` unless CI passes and one teammate approves
- [ ] README quick start works on a fresh clone. Ask Noah to try it while you watch, and fix whatever trips him up

---

## 1. Access (Blocking, 15 min)

- [ ] Add Noah and Demilade as collaborators on `davistar21/meridian`
- [ ] Protect `main`: require PRs, 1 approval, passing checks, linear history (squash merge); no force pushes
- [ ] Cloud access for whoever deploys. Azure credits from the organisers are **unconfirmed**; apply for Azure for Students anyway
- [ ] Shared password manager vault (Bitwarden's free tier works) for secrets. Secrets never go in chat or in the repo

## 2. Repo and tooling (Blocking)

Layout:

```
meridian/
├── apps/web/                 Next.js: PWA, dashboard, API
│   └── src/
│       ├── app/(capture)/    frontend (you)
│       ├── app/(dashboard)/  frontend (you)
│       ├── app/api/          thin route handlers (backend)
│       └── server/           services, db, auth, storage (backend)
├── packages/core/            Zod contracts, enums, crypto helpers (shared)
├── tools/verifier/           offline evidence-pack verifier (later)
├── workers/analysis/         Python worker
├── infra/                    compose files, Caddyfile, deploy scripts
└── docs/
```

- [ ] pnpm workspace (`pnpm-workspace.yaml`), Node **26 LTS** pinned in `.nvmrc` and `engines`, pnpm pinned with `packageManager` (Corepack)
- [ ] `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; each package extends it
- [ ] ESLint (flat config) + Prettier at the root; `pnpm lint` and `pnpm format`
- [ ] Pre-commit hook (lefthook or husky + lint-staged): format, lint and typecheck staged files
- [ ] Root scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:int`, `test:e2e`, `db:migrate`, `db:seed`, `db:reset`
- [ ] `.editorconfig`, `.gitattributes` (`* text=auto eol=lf`, because you're on Windows and the others may not be)
- [ ] `.gitignore` covering `.env*` except `.env.example`

## 3. Local services (Blocking)

`infra/compose.yaml`:

- [ ] `db`: `postgis/postgis` image (pin a major tag), with a named volume and a healthcheck
- [ ] `db-test`: a second Postgres on another port for integration tests, using tmpfs so it's fast and disposable
- [ ] `blob`: Azurite (the Azure Blob emulator)
- [ ] Profiles: default = services only (you run Next and the worker natively); `full` = everything in containers, the same as production

## 4. Next.js app skeleton (Blocking)

- [ ] Next.js, current stable, App Router, TypeScript, `output: "standalone"`
- [ ] **Env validation:** a Zod schema in `src/server/env.ts` that fails at boot on a missing or invalid variable; `.env.example` documents every variable
- [ ] **Logging:** pino, JSON in production, with redaction of anything named like `name`, `phone`, `nin`, `email`, `ip`, `lat`, `lng`, `token`, `authorization`. Write a test that proves redaction works
- [ ] **Error format:** one envelope for every API error, e.g. `{ error: { code, message, details? } }`, defined in `packages/core`, plus a helper that wraps route handlers to catch, log and format errors
- [ ] **Request ID** on every request, carried in the logs
- [ ] **Security headers** in `next.config`: CSP (strict, plus whatever camera, worker and blob URLs need), HSTS, `Permissions-Policy` allowing camera, microphone, geolocation and motion sensors on our origin only, no referrer
- [ ] **Edge rule:** API handlers must never read or log the client IP or user agent. Add a lint rule or test that greps `server/` for `x-forwarded-for` and `user-agent`
- [ ] `GET /api/health`
- [ ] **Auth seam:** a `getSession()` function and `requireRole(...roles)` guard in `src/server/auth/`, with a dev-only implementation that reads a seeded user from a cookie. The backend replaces it with real auth. The six roles from the PRD go in `packages/core` as an enum
- [ ] **Sample endpoint** `GET /api/geo/wards?lga=…` end to end, as the pattern everyone copies

## 5. Database (Blocking)

- [ ] Drizzle ORM + drizzle-kit; schema in `apps/web/src/server/db/schema/`, one file per area; migrations committed
- [ ] Migration 0001: extensions `postgis` and `pgcrypto`; tables `states`, `lgas`, `wards` (with geometry), `polling_units` (with point), `users` (staff only, never observers), `jobs`
- [ ] `jobs` table: `id, type, payload jsonb, status, attempts, run_after, locked_at, last_error, created_at`, plus an index for `SKIP LOCKED` polling
- [ ] Seed script: 2 synthetic states, 3 LGAs each, 5 wards each, 10 polling units each with plausible coordinates, and one staff user per role. **No real people's data, ever**
- [ ] `db:reset` drops, migrates and seeds in one go

## 6. Blob storage (Blocking)

- [ ] A `BlobStore` interface in `src/server/storage/` (`createUploadUrl`, `createDownloadUrl`, `head`, `delete`) with an Azure implementation that works against Azurite locally and Azure Blob in production
- [ ] A private `evidence` container created on boot in development

## 7. Python worker skeleton (Blocking)

- [ ] `workers/analysis` managed with `uv`; `ruff` (lint and format), `pyright`, `pytest`
- [ ] Job loop: claim with `SELECT … FOR UPDATE SKIP LOCKED`, run the handler, mark done or failed with backoff, and shut down cleanly on SIGTERM
- [ ] Handler registry with one `echo` job type, plus a test
- [ ] Same logging rules as the web app: JSON, PII redaction
- [ ] Dockerfile

## 8. Tests (Blocking)

- [ ] Vitest workspace: unit tests for `packages/core` and `server/`; integration tests (`*.int.test.ts`) against `db-test`, migrated fresh per run, each test in a transaction that rolls back
- [ ] One example of each, for the sample endpoint
- [ ] Playwright with a desktop project and a **mobile Chrome** project; one smoke test that loads `/capture` and `/dashboard` (Day 2 is fine)

## 9. CI (Blocking)

GitHub Actions on every PR and push to `main`:

- [ ] Install with pnpm cache → lint → typecheck → unit tests → integration tests (Postgres + PostGIS as a service container) → `next build`
- [ ] Worker job: `uv sync` → ruff → pyright → pytest
- [ ] Secret scan (gitleaks)
- [ ] Make all of these required checks on `main`
- [ ] Day 2: Playwright smoke job; Renovate or Dependabot weekly; `pnpm audit` / `pip-audit` reported, not blocking

## 10. Team conventions (Blocking, short)

- [ ] `README.md`: what Meridian is (two lines), prerequisites, quick start, scripts, where docs live
- [ ] `CONTRIBUTING.md`:
  - short-lived branches `feat/…`, `fix/…`; squash merge; Conventional Commit titles
  - every PR: tests for new logic, no PII in logs, contracts updated in `packages/core` first
  - **how to add an endpoint:** add the contract in core → service in `server/` with unit tests → thin route → integration test
- [ ] `CODEOWNERS`: `packages/core/crypto/**` and `server/trust/**` need review from both Noah and Demilade; `app/(capture)/**` and `app/(dashboard)/**` are yours
- [ ] `docs/adr/` with ADR-001 (one Next.js app + Python worker) and ADR-002 (pseudonym-per-ward-per-day model), copied from the PRD decisions
- [ ] PR template with a checklist: tests, contracts, PII, screenshots for UI

## 11. Contracts v0 (Blocking: a 60–90 min session with Noah and Demilade)

Do this together on day 1. It's the line between your frontend work and their backend work. In `packages/core/src/contracts/`:

- [ ] Enums: roles, incident types (the 10 from the PRD), report status, liveness verdict (`pass | flag | inconclusive`)
- [ ] Capture manifest: chunk hashes, chain head, sensor digest, device public key, signature, capture type (photo/video), timestamps
- [ ] Pseudonym enrolment: blinded request → blind signature response
- [ ] Upload URL: request → `{ url, expiresAt, blobKey }`
- [ ] Report submit: manifest + pseudonym + signature + note → `{ reportId, status }`
- [ ] Incident list and detail (witness count, collusion flag, liveness, classifier output, location at the caller's precision)
- [ ] Analyst action: confirm or correct type, escalate
- [ ] Evidence pack: request → `{ packId, downloadUrl }`
- [ ] Error envelope

Mock implementations of each endpoint returning schema-valid fake data let you build screens before the real backend exists. Agree who owns each mock (backend does).

## 12. PWA shell (Day 2)

- [ ] Serwist (service worker for Next.js) scoped to `/capture`
- [ ] Web app manifest with a **neutral name and icon** (e.g. "Notes") for the capture app; `display: standalone`, portrait
- [ ] Installable on Android Chrome, checked on a real phone over HTTPS (use your staging URL or a tunnel; camera and sensors need HTTPS)

## 13. Deploy (Day 2–3)

- [ ] One small VM (Ubuntu LTS; Azure if credits arrive, otherwise any cheap provider) with Docker; firewall open on 80/443 only, SSH by key only
- [ ] `infra/compose.prod.yaml`: web, worker, db (Postgres + PostGIS, volume on a managed disk), Caddy (automatic HTTPS)
- [ ] Images built in CI and pushed to GitHub Container Registry; deploy on merge to `main` via SSH (`docker compose pull && up -d`), with migrations run before the web container starts
- [ ] **Staging** URL now; production is the same stack later
- [ ] Nightly `pg_dump`, encrypted, to Azure Blob; test a restore once
- [ ] Error monitoring (Sentry's free tier) for web and worker, with PII scrubbing on

---

## Running the full demo locally

The end-to-end demo (enrol a phone, send a report offline, review it, build
and verify an evidence pack) needs every piece running against real data:

1. `pnpm services:up`, then `pnpm db:migrate` (migration `0011` adds places
   and v0.4 reviews to incidents) and `pnpm db:seed`.
2. `pnpm --filter @meridian/web blob:cors`. Without it the phone's upload to
   Azurite is blocked by the browser and reports stay at "waiting". Set
   `APP_ORIGINS` (comma-separated) if you serve the app from another address.
3. `pnpm dev:worker` (or `pnpm dev`, which runs web and worker together). The
   worker fills in liveness checks; without it reports never reach "analysed".
4. Leave `NEXT_PUBLIC_API_MOCKS` empty in `apps/web/.env.local` so every call
   hits the real API.

**Offline (airplane-mode) step.** The service worker only serves the app
offline from a production build; `next dev` waits on its reload socket and
hangs. Build and start on another port:

```sh
cd apps/web
pnpm build
pnpm start --port 3100
```

A production server refuses `AUTH_DEV_LOGIN=true`, so put
`AUTH_DEV_LOGIN=false` in `apps/web/.env.production.local` (git-ignored) and
sign staff in with the demo accounts below. Open the phone app once while
online and let the home screen load: that keeps the ward's places on the
phone, sealed with the PIN, so a report can name its polling unit offline.

**Verify a pack.** `/verify` checks a downloaded evidence pack in the browser
with `@meridian/verifier`; nothing is uploaded. Changing one byte of the zip
makes it fail and name the altered piece.

---

## Demo staff sign-in

`pnpm db:seed` creates one account per role with a known development password
and a shared authenticator secret. These are synthetic and must never be used
outside development.

| Email                            | Role                    |
| -------------------------------- | ----------------------- |
| `folasade.adeyemi@meridian.test` | `admin`                 |
| `chinedu.okafor@meridian.test`   | `accreditation_officer` |
| `aisha.bello@meridian.test`      | `vetted_analyst`        |
| `ifeoma.nwosu@meridian.test`     | `volunteer`             |
| `kehinde.olawale@meridian.test`  | `legal`                 |

- Password: `demo-password`
- TOTP secret: `JBSWY3DPEHPK3PXP`

`POST /api/auth/login` takes `{ email, password, totp }` and sets an opaque
`meridian_session` cookie (12-hour absolute, 1-hour idle). For quick role
switching during frontend work, `GET /api/dev/login?userId=<id>` still works
while `AUTH_DEV_LOGIN=true`.

An admin creating a staff account with `POST /api/users` gets the password,
TOTP secret and `otpauth://` URL back **once** in `credentials`. Hand them to
the new staff member out of band; they are not stored in plaintext and cannot
be retrieved again.

---

## What unblocks whom

| They need                                    | From section                     |
| -------------------------------------------- | -------------------------------- |
| A running DB with geography to build against | 3, 5                             |
| A pattern to copy for every endpoint         | 4 (sample endpoint), 10 (how-to) |
| Auth and roles to guard endpoints            | 4 (auth seam)                    |
| Somewhere to put media                       | 6                                |
| Somewhere to run analysis                    | 7                                |
| Confidence their code works                  | 8, 9                             |
| Agreement on what the frontend expects       | 11                               |

Sections 1–11 unblock them. Sections 12 and 13 unblock _you_: testing capture on a real phone needs HTTPS.
