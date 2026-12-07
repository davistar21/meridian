# Note to David: storage additions, and a queue heads-up

From Noah. Branch `feat/ingest`.

## 1. Two new `BlobStore` methods (additions only)

Evidence packs need to read videos out of storage and save the finished zip, so I added two methods to `apps/web/src/server/storage/blob.ts`. Nothing existing changed.

- `read(key)` streams a stored file piece by piece, or returns `null` if it's missing.
- `write(key, body, { contentType })` stores a file from a stream of pieces. Plain byte arrays are wrapped as Buffers, because Azure's `uploadStream` calls Buffer methods on them.

They're tested against Azurite in `storage/blob.int.test.ts`. If you swap storage providers, these two need implementing too.

## 2. Heads-up: the worker claims every job type

`CLAIM_SQL` in `workers/analysis/.../queue.py` takes the next queued job of any type. If the web server ever puts a job of its own in `jobs` (one the Python worker has no handler for), the worker grabs it, fails it 5 times and marks it `failed`.

Nothing does that today: evidence packs are built in the web server without the queue. If we ever need Node-side jobs, the claim should filter to the handler types the worker knows, e.g. `AND type = ANY(%(types)s)`.
