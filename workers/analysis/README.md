# Meridian analysis worker

Claims jobs from the Postgres `jobs` table (schema owned by `apps/web/drizzle`) and runs the
matching handler in `src/meridian_worker/handlers`.

```powershell
python -m uv sync
$env:DATABASE_URL = "postgres://meridian:meridian@localhost:54320/meridian"
python -m uv run meridian-worker
```

Checks: `python -m uv run ruff check .`, `python -m uv run pyright`, `python -m uv run pytest`.
Integration tests (`-m integration`) need the test database migrated; running the web app's
`pnpm test:int` does that.

## Adding a job type

1. Write `def my_job(payload: dict) -> dict` in `handlers/` and register it in `HANDLERS`.
2. Unit-test it in `tests/`.
3. Enqueue it from the web app with `enqueue(db, "my_job", payload)`.
