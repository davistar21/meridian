# Note to Demilade: changes needed on your side

From Noah. Ingest (`POST /api/reports`) is built on `feat/ingest`. Three things need changes in code you own. I haven't touched any of it.

## 1. Worker: refuse the report when `verify_media` fails

**What happens today:** ingest accepts a report, attaches it to an incident and queues `verify_media`. If the worker finds the video doesn't match what the phone signed, it stores `{ ok: false, reason }` on the job. Nothing reads that result, so the report stays `verified` and keeps counting as a witness.

**Agreed behaviour:** the worker acts on its own result straight away.

When `verify_media` returns `ok: false`, do this **in the same transaction** that marks the job done:

```sql
UPDATE reports
SET status = 'rejected', rejection_reason = 'media_check_failed: ' || %(reason)s
WHERE verify_media_job_id = %(job_id)s AND status <> 'rejected'
RETURNING id;

-- for the id returned above (no row returned = nothing to do)
UPDATE incident_reports SET status = 'rejected' WHERE report_id = %(report_id)s;
```

- Find the report through `reports.verify_media_job_id`. The job payload deliberately carries no report id, so don't add one.
- Keep it in one transaction with `queue.complete` (David's `queue.py`), so a crash can't leave the job done and the report still `verified`.
- Retried storage errors (no result) change nothing. Only a final `ok: false` does.

## 2. Worker: don't overwrite `rejected` with `analysed`

`report_writer.py` sets `incident_reports.status = 'analysed'` unconditionally. If `verify_media` rejects a report first, `analyse_report` would bring it back. Please guard it:

```sql
UPDATE incident_reports
SET liveness = %s, classifier = %s,
    status = CASE WHEN status = 'rejected' THEN 'rejected' ELSE 'analysed' END
WHERE report_id = %s
RETURNING report_id
```

Saving the liveness and classifier on a rejected report is fine. It's useful context for reviewers.

## 3. Incidents: rejected reports stay listed but don't count

Agreed rules:

- **A rejected report stays visible** in the incident detail, with status `rejected`, so reviewers can see failed or suspicious attempts.
- **It does not count:** not toward `witnessCount`, `multiWitness`, `collusionFlag`, `duress` or `reportCount`. In `incidents/service.ts`, filter out `status = 'rejected'` before calling `incidentCounts(...)`, both for the list and for the detail view.
- **An incident whose reports are all rejected stays on the dashboard** with 0 witnesses. Reviewers dismiss it themselves. No auto-dismiss.

## 4. Places: where collation centres plug in

Ingest checks a report's place with `findPlace(db, placeId)` in `apps/web/src/server/ingest/place.ts`. It returns `{ wardId, kind }` or `null`. Today it only knows polling units, so a report filed at a collation centre is refused as `unknown_place`.

When you add collation centres, extend `findPlace` to look them up too and return `kind: "collation_centre"`. Ingest needs nothing else changed.

**Open team question:** code names are issued per ward, but LGA and state collation centres cover many wards. Which ward's observers may report from them? We need a team decision before this part works.

## 5. Small edit made to your test reset

With Noah's OK, I added one line to `resetIncidentFixtures` in `apps/web/src/server/db/seed/incidents.ts`: it now deletes `evidence_packs` before `incidents`. Evidence packs deliberately block an incident from being deleted (so evidence handed to lawyers can't vanish by accident), and without the line your per-test reset failed.
