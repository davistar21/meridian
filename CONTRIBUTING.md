# Contributing

## Branches and PRs

- Branch from `main`: `feat/…`, `fix/…`, `chore/…`, `docs/…`. Keep branches short-lived (a day or two).
- PR titles use Conventional Commits (`feat(ingest): verify device signature`). We squash-merge, so the title becomes the commit.
- **CI is offline for now** (GitHub Actions is unavailable on this account). Until it's back, the `pre-push` hook is our CI: it runs format, lint, typecheck and unit tests, and blocks the push if anything fails. Don't bypass it with `--no-verify`. Run `pnpm test:int` (and `pnpm test:worker` if you touched the worker) before opening a PR, and say so in the PR description.
- Every PR needs one approval. Anything under `packages/core/src/crypto/` or `apps/web/src/server/trust/` needs both backend developers (see CODEOWNERS).
- Small PRs. If it's over ~400 changed lines, split it.

## The non-negotiables

1. **No personal data in logs. Ever.** Use the logger in `server/logger.ts` (it redacts known keys) and never log request bodies, credentials, pseudonyms or locations. If you add a new identifying field name, add it to `REDACTED_KEYS` in both the web app and the worker.
2. **Never read the client IP or user agent.** The privacy guard test fails if you do. Don't weaken the test.
3. **Contracts first.** Any change to a request or response shape starts in `packages/core/src/contracts`, in its own commit, and gets mentioned to the frontend.
4. **Tests come with the logic.** Services get unit or integration tests; crypto gets tamper tests (flip one byte, verification must fail).
5. **No real people's data** in seeds, fixtures, tests, screenshots or demos. Synthetic only.
6. **No paid AI calls in tests or CI.** `CLASSIFIER_PROVIDER=mock` everywhere except the evaluation run.

## How to add an endpoint

Copy `GET /api/geo/wards`:

1. **Contract:** add request/response schemas in `packages/core/src/contracts/<area>.ts` and export them from `index.ts`.
2. **Service:** a plain function in `apps/web/src/server/<area>/service.ts` that takes `db` and validated input, returns contract-shaped data, and throws `ApiError` (`notFound`, `forbidden`, …). No `Request`, no Next.js.
3. **Route:** `apps/web/src/app/api/<path>/route.ts`, wrapped in `route()`. Auth (`requireRole`), parse (`parseQuery` / `parseBody`), call the service, `Response.parse(...)` the result. Keep it under ~15 lines.
4. **Tests:** `service.int.test.ts` for the service against the test DB, and `route.int.test.ts` for status codes, auth and the error envelope. Use `requestAs(role, url)` from `test/helpers.ts`.

## Database changes

1. Edit `apps/web/src/server/db/schema/*.ts`.
2. `pnpm --filter @meridian/web db:generate --name=<what_changed>` and **read the generated SQL**. Drizzle drops the SRID on PostGIS columns; fix it to `geometry(Point, 4326)` by hand.
3. `pnpm db:migrate`, then commit the schema and migration together. Never edit a migration that's already on `main`.

## Worker jobs

Add a handler in `workers/analysis/src/meridian_worker/handlers/`, register it in `HANDLERS`, add its name to `JobType` in `apps/web/src/server/jobs/enqueue.ts`, and test it in `workers/analysis/tests/`.

## Decisions

Anything hard to reverse (a library for crypto, a data model choice, a privacy trade-off) gets a short ADR in `docs/adr/` using the existing ones as the template.
