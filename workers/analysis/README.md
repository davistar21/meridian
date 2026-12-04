# Meridian analysis worker

Claims jobs from the Postgres `jobs` table (schema owned by `apps/web/drizzle`) and runs the
matching handler in `src/meridian_worker/handlers`.

```powershell
python -m uv sync
$env:DATABASE_URL = "postgres://meridian:meridian@localhost:54320/meridian"
$env:BLOB_CONNECTION_STRING = "<the web app's BLOB_CONNECTION_STRING>"
$env:BLOB_CONTAINER = "evidence"
python -m uv run meridian-worker
```

`BLOB_CONNECTION_STRING` and `BLOB_CONTAINER` are required by `verify_media`,
and by `analyse_report` only when it has to transcribe media or fetch
keyframes. The `verify_media` payload has no location or identity fields; the
`analyse_report` payload carries note/transcript content plus a coarse
`distanceToWardM`, never exact GPS or a pseudonym (see `VerifyMediaJob` and
`AnalyseReportJob` in `packages/core`).

`analyse_report` also needs `DATABASE_URL` because it writes `liveness` and
`classifier` back to `incident_reports`. A missing report row means ingest has
not clustered the report yet, so the job raises and retries with backoff.

Optional analysis adapters:

```powershell
$env:CLASSIFIER_PROVIDER = "mock"   # default; no network or key
# $env:CLASSIFIER_PROVIDER = "claude"
# $env:CLASSIFIER_MODEL = "<model id>"
# $env:ANTHROPIC_API_KEY = "..."
$env:TRANSCRIBER = "none"           # default; no model download
# $env:TRANSCRIBER = "whisper"
# $env:WHISPER_MODEL = "small"
```

The Claude and faster-whisper adapters are imported lazily; install
`anthropic` / `faster-whisper` into the worker environment only when you enable
them. Unit tests always use the mock classifier and never call a paid API.

Checks: `python -m uv run ruff check .`, `python -m uv run pyright`, `python -m uv run pytest`.
Integration tests (`-m integration`) need the test database migrated; running the web app's
`pnpm test:int` does that.

## Adding a job type

1. Write `def my_job(payload: dict) -> dict` in `handlers/` and register it in `HANDLERS`.
2. Unit-test it in `tests/`.
3. Enqueue it from the web app with `enqueue(db, "my_job", payload)`.
