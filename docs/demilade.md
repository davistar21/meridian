# Demilade: intelligence, situation room and operations

**Mission:** turn a stream of verified reports into incidents an analyst can trust, decide what's real, and keep the situation room safe and usable: who signs in, who sees what, and what the AI and the replay detectors say.

You own the read side of the system (incidents, dashboard data), staff auth and the analysis worker. Noah owns the write side (accreditation, ingest, evidence).

Read first: `docs/PRD.md` (§4 F3, §6 AI and detection), `packages/core/src/contracts/incidents.ts`, `workers/analysis/README.md`, `CONTRIBUTING.md`.

**Team deadline: 6 Dec.** Everything below is built by 6 Dec; 7–14 Dec is fine-tuning (real-phone testing, fixes, evaluation runs, rehearsals) before Demo Day on 15–16 Dec. Anything marked "else fine-tuning week" is the first thing to slip if a day runs out.

## What you own

| Area                           | Paths                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| Staff auth and user admin      | `apps/web/src/server/auth/**`, `app/api/auth/**`, `app/api/users/**`               |
| Geography endpoints            | `apps/web/src/server/geo/**`, `app/api/geo/**`                                     |
| Incidents, clustering, reviews | `apps/web/src/server/incidents/**`, `app/api/incidents/**` (except evidence-packs) |
| Analysis worker                | `workers/analysis/**`                                                              |
| INEC clause mapping            | `docs/sources/`, `packages/core/src/taxonomy.ts`                                   |
| Evaluation harness             | `eval/**`                                                                          |

## Day 1–2: mocks first (done 30 Nov, PR #2)

Every endpoint below exists and returns **schema-valid fixture data** from `src/server/mocks/`, with the response header `x-meridian-mock: 1`. The dashboard gets built against these. Replace them one at a time; shape changes go into `packages/core` first.

## PRD v0.4 changes (4 Dec): please read first

The PRD now defines an incident as **one place + one type + one day** (PRD §4 F3, decisions 12–17). This changes some of what PR #8 shipped. Nothing you built is wasted: the lock, the transaction seam, the precision-by-role logic and the counts all stay.

- [ ] **Clustering rule** (`server/incidents/cluster.ts`): match only when `placeId` and `type` are equal, on the same election day, and the incident's latest outcome isn't `dismiss`. A reviewed incident keeps taking reports; count them as `reportsSinceReview`. Remove `CLUSTER_RADIUS_M` and the ward/20-minute rule. Add tests:
  - two polling units in one school stay apart;
  - two types at one unit stay apart;
  - the same unit and type later in the day joins.
- [ ] **Places:** add `placeId` to `IncidentReportSnapshot`, `incidents` and `IncidentSummary`. A place is a polling unit (P0) or a ward, LGA or state collation centre (P1, seeded for the pilot state). `/api/geo` gains a place search by ward (name or INEC code) for the capture picker. Volunteers see the place name; only exact GPS stays role-gated.
- [ ] **Type comes from the observer:** an incident's `type` is the reports' type (the analyst's correction once there is one), never the classifier's. The classifier result becomes a `hint`, shown only when it disagrees or the type is "other".
- [ ] **Review contract:** replace `ReviewAction` with:
  - `credible: boolean`;
  - optional `type` (correction);
  - `outcome`: `escalate | publish | legal | record | dismiss`;
  - `escalatedTo` (free text) when the outcome is `escalate`;
  - a `comment` required for `dismiss`.

  Keep the observer's original type on each report.

- [ ] **Queue order:** duress, then witness count (descending), then oldest first. Filters for place type and outcome.

I'll draft the `packages/core` contract changes as a PR for you to review, so the shapes are agreed before you change the service.

## Work list

### 1. Staff auth (P0, done 1 Dec, PR #3)

The dev cookie in `server/auth/session.ts` is a placeholder. Replace it behind the same `getSession()` / `requireRole()` signature so no route changes.

- [x] Sessions table; HttpOnly, Secure, SameSite=Lax cookie; 12-hour absolute and 1-hour idle expiry.
- [x] Sign-in: password (argon2id) + TOTP, or passkeys (WebAuthn) if you're comfortable. Rate-limit attempts.
- [x] `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` (add contracts to core).
- [x] CSRF protection on state-changing staff endpoints (Origin check is enough on same-site).
- [x] Keep dev login working when `AUTH_DEV_LOGIN=true`, so frontend work isn't slowed.

### 2. User admin (P0, done 1 Dec, PR #4; audit hook waits on Noah)

- [x] `GET/POST /api/users`, `PATCH /api/users/:id` (role change, disable), admin only.
- [ ] Every change writes to Noah's custody log via `recordAccess()`. **Blocked:** the seam is `server/auth/audit.ts`; swap its no-op body for Noah's `recordAccess()` when it lands (due 3 Dec). Self-disable, self-demote and last-admin guards plus immediate session revocation are already in place.

### 3. Geography (P0, done 28 Nov, PR #1)

- [x] `GET /api/geo/states`, `/lgas?stateId=`, `/polling-units?wardId=` (the wards endpoint is the example to copy).
- [x] `GET /api/geo/locate?lat=&lng=`: nearest polling unit and ward for a point (PostGIS `<->`). The capture screen uses it to show "you're at Demo Polling Unit 4".

### 4. Incidents and clustering (P0, by 5 Dec)

- [x] Tables: `incidents`, `incident_reports`, `reviews`. `incident_reports` is an incidents-owned read model; Noah's reports table remains the evidence source of truth.
- [x] Clustering: when a report is attached, use an active incident (not dismissed) within a 20-minute rolling window of its latest report. Within that window, the same ward always matches; another ward matches only within 2 km of the incident's first known point. Otherwise open a new incident. A transaction-scoped advisory lock prevents concurrent double-creation; `assignReportToIncidentInTx` is available for Noah's ingest transaction.
- [x] **Witness count = distinct valid pseudonyms**; `multiWitness` when ≥ 3; `collusionFlag` when one device-key thumbprint appears under 2+ pseudonyms in the incident (Noah stores the thumbprint). `duress` is raised on the incident when any report has it.
- [x] `GET /api/incidents` (filters, cursor pagination) and `GET /api/incidents/:id`, backed by the database and seeded with the six demo incidents.
- [x] **Location precision by role:** `vetted_analyst` and `legal` get `precision: "exact"`, and each such view calls `recordIncidentAccess()` (the no-op custody seam until Noah's `recordAccess()` lands); everyone else gets `precision: "ward"`. One function, tested for every role.
- [x] Media URLs: short-lived BlobStore download URLs only for `vetted_analyst` and `legal`; each signed URL is passed to the same custody seam. A storage outage returns `null` rather than hiding the incident.
- [x] `POST /api/incidents/:id/reviews`: confirm, correct (type required), escalate, dismiss, persisted with the update.
- [x] Duress: reports with `duress: true` raise the visible `duress` flag on the incident.
- [ ] Wire the custody seam to Noah's real `recordAccess()` when it lands (tracked in Handoffs).
- [x] `analyse_report` writes `liveness` and `classifier` into `incident_reports` by `report_id`. A missing row means ingest has not clustered the report yet, so the job retries rather than dropping the result.

### 5. Analysis worker (P0, by 6 Dec; `verify_media` done in PR #5)

Handlers in `workers/analysis/src/meridian_worker/handlers/`:

- [x] `verify_media`: download the blob, check its SHA-256 and size against the manifest, and recompute chunk hashes where possible. Noah's ingest depends on this result. The payload is the strict, PII-free `VerifyMediaJob` contract; permanent mismatches return `ok: false` so the job completes, while transient storage errors retry.
- [x] `analyse_report`: strict `AnalyseReportJob`, orchestration, and write-back into `incident_reports`. The job carries a coarse `distanceToWardM`, never exact GPS, and never a pseudonym.
- [x] **Liveness signal maths** (no AI, no cost): motion/gyroscope correlation, a stdlib FFT-style screen-periodicity check (Moiré, banding); context checks (distance to ward, timestamps in the election window, no clock jumps). Each signal returns `pass | flag | inconclusive` with a score and a one-line reason. Missing features stay `inconclusive`.
- [x] **Transcription seam:** payload transcript by default; with `TRANSCRIBER=whisper`, voice notes (or video audio) are transcribed on CPU. Tests never download a model.
- [x] **Classifier:** `mock` is the default (observer's chosen type, then a transparent keyword guess, labelled `mock`); `claude` is an opt-in adapter selected by `CLASSIFIER_PROVIDER`, with keyframes + note + transcript only, never GPS or pseudonym. Tests use `mock` only; no paid calls in CI.
- [x] **Feature seam:** `FeatureProvider` supplies the derived motion, gyroscope and luminance series. The default provider is context-only until the real optical-flow/sensor-log extractor lands in fine-tuning week.
- [ ] Real video/sensor feature extraction and threshold calibration on the recorded clips (fine-tuning week).

### 6. INEC clause mapping (P1, by 6 Dec, else fine-tuning week)

- [x] Download INEC's 2026 Conduct of Elections guidelines into `docs/sources/`. The PDF, a searchable OCR copy, the source URL, retrieval date and SHA-256 are committed.
- [x] For each incident type, record the clause number and a one-line summary in `packages/core/src/taxonomy.ts`; the dashboard shows it. Cite it as "published by INEC", not "gazetted". Vote buying and ballot-box snatching carry explicit caveats because the guidelines are procedural and do not create standalone offences for them.

### 7. Evaluation harness (P0: scripts by 6 Dec; run on the recorded clips in the fine-tuning week)

- [x] `eval/liveness`: reads a JSONL set of derived-feature cases (`real` / `screen`), runs the liveness signals, and outputs precision, recall, inconclusive rate and a confusion matrix per signal and combined. The feature extractor that fills the JSONL from recorded clips is the remaining fine-tuning item.
- [x] `eval/classifier`: reads labelled scripted-report JSONL, runs the deterministic mock classifier by default or the real Claude classifier once with `--provider claude`, and outputs accuracy, macro F1, per-class metrics and a confusion matrix. It never prints note or transcript text.
- [ ] Run both on the recorded clips / labelled set and put the numbers straight into the evaluation doc. Report them honestly, failures included.

### 8. Public aggregate view (P2)

- [ ] `GET /api/public/summary`: counts per LGA, published with a delay, no locations.

## Handoffs

| You give                                    | To                    | By                                                       |
| ------------------------------------------- | --------------------- | -------------------------------------------------------- |
| Mocked endpoints                            | Frontend              | Done                                                     |
| Geo endpoints incl. `locate`                | Frontend (capture)    | Done                                                     |
| Real auth behind the same seam              | Everyone              | Done                                                     |
| Incident IDs and incident → reports mapping | Noah (evidence packs) | Built; Noah calls `assignReportToIncidentInTx` at ingest |
| `verify_media` results                      | Noah (ingest)         | Done                                                     |
| `analyse_report` write-back                 | Noah (ingest)         | Done; enqueue after `assignReportToIncidentInTx`         |

| You need                                                              | From | By    |
| --------------------------------------------------------------------- | ---- | ----- |
| `recordAccess()`                                                      | Noah | 3 Dec |
| Reports stored + `analyse_report` jobs queued, device-key thumbprints | Noah | 5 Dec |

## Done means

Contract-valid responses, unit tests for logic (especially location precision and witness counting), an integration test per endpoint, worker handlers tested with `mock`, no PII in logs, and the demo steps you own (4, 5, 6) working live.
