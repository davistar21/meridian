# ADR-001: One Next.js app plus a Python worker

- Status: accepted (28 Nov 2026)
- Deciders: whole team

## Context

Three developers, 16 days to Demo Day, then real use in January. We need a capture PWA, a staff dashboard, an API, and CPU-heavy analysis (computer vision, speech-to-text).

## Decision

- **One Next.js app** (App Router) serves the capture PWA, the dashboard and the API, deployed as **one container**.
- Business logic lives in `apps/web/src/server/` as plain functions that take a `Db`; route files stay thin. This keeps services testable without Next.js and lets us move the API out later if we must.
- **A separate Python worker** handles analysis, because OpenCV and Whisper live in Python. It shares nothing with the web app except the database.
- **Queue = a Postgres `jobs` table** claimed with `FOR UPDATE SKIP LOCKED`. No Redis.
- **Media bypasses Next.js**: phones upload straight to blob storage via short-lived URLs.
- **Not serverless**: request size and duration limits fight video and long jobs. We run containers on a VM.

## Consequences

- One deploy, one domain, shared types with no publishing step.
- The worker and the web app must agree on job types and payloads by convention (`JobType` in `server/jobs/enqueue.ts` ↔ `HANDLERS` in the worker).
- If the API ever needs to scale separately from the UI, the `server/` layer moves out with little rework.
