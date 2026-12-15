# Integrations

What Meridian connects to, and how to receive its webhooks.

## Incident export

`GET /api/incidents/export?format=csv|geojson`, or **Export** on the incident queue.
It takes the queue's filters (`type`, `wardId`, `lgaId`, `since`, `review`).

It follows the same rules as the screen:

- volunteers and admins get the ward centre (`precision: ward`), and `accuracy_m` is empty;
- vetted analysts and legal get the GPS point, and each exact location is written to the custody log, as when they view it on screen;
- legal gets only incidents sent to legal.

The GeoJSON is RFC 7946 (`[lng, lat]`). Text cells in the CSV that start with `= + - @` get a leading apostrophe, so a spreadsheet can't run them as formulas.

An export is capped at 1,000 incidents: one election day, not the archive.

## Webhooks

Admins add webhooks under **Integrations**. The only event is `incident.reviewed`: unreviewed reports are never sent. A test sends `ping`.

### What a post looks like

```http
POST /your/path
Content-Type: application/json
Meridian-Event: incident.reviewed
Meridian-Delivery: 2bef7bf6-9506-48b4-ad38-d2f539d9606d
Meridian-Signature: t=1765693950,v1=5f0c…

{"id":"2bef7bf6-…","event":"incident.reviewed","createdAt":"…","data":{
  "id":"…","type":"vote_buying","outcome":"escalate","escalatedTo":"INEC Lagos REC desk",
  "reviewedAt":"…","ward":{"id":"…","name":"Itamerin"},
  "place":{"code":"38-01-04-010","name":"Youth Centre, Itamerin"},
  "witnesses":4,"duress":false,"firstReportAt":"…","lastReportAt":"…"}}
```

The payload never contains:

- a GPS point;
- media or a link to it;
- a code name;
- an observer's note.

The contract (`IncidentReviewedPayload` in `packages/core`) is strict, so adding any of these fails before anything is queued. A receiver that needs evidence asks a legal officer for an evidence pack.

### Checking the signature

`v1` is the hex HMAC-SHA256 of `"<t>.<raw body>"`, keyed with the secret shown once when the webhook was added. Check it against the raw bytes, before parsing. Reject old timestamps to stop replays.

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(rawBody, header, secret, toleranceS = 300) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (!m) return false;
  const [, t, v1] = m;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceS) return false;
  const want = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return timingSafeEqual(Buffer.from(v1), Buffer.from(want));
}
```

```python
import hashlib, hmac, re, time

def verify(raw_body: bytes, header: str, secret: str, tolerance_s: int = 300) -> bool:
    m = re.fullmatch(r"t=(\d+),v1=([0-9a-f]{64})", header or "")
    if not m or abs(time.time() - int(m[1])) > tolerance_s:
        return False
    want = hmac.new(secret.encode(), m[1].encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(m[2], want)
```

### Delivery

The analysis worker sends posts, not the web request, so a slow receiver never slows a review.

- **Success and retries.** Any 2xx answer counts as delivered. Anything else, or no answer within 10 s, is tried 6 times in all over about a minute (waits of 2, 4, 8, 16 and 32 s), then marked failed.
- **Duplicates.** Retries send the same bytes with the same `Meridian-Delivery` id, so use that id to drop duplicates.
- **Ordering.** Order isn't guaranteed: use `reviewedAt`.
- **The admin screen.** It shows the last 20 posts for each webhook, with the answer code or error.
- **Addresses.** Deployed, Meridian only accepts `https` addresses on public hosts. Development allows `http://localhost`.
- **Secrets.** A secret is shown once. To rotate it, delete the webhook and add it again.

Chat tools such as Slack expect their own message format, so they need a small relay that checks the signature and reformats the post.

## Polling units

Admins load INEC's list under **Integrations** → **Polling units**: a CSV with these columns:

- `pu_code`;
- `pu_name`;
- `ward`;
- `lga`;
- `state`;
- `lat`;
- `lng`.

INEC-style headings such as `Delimitation`, `Latitude` and `Polling Unit` also work, and codes like `24/10/1/3` are padded to `24-10-01-003`.

- **Checks.** The file is checked in the browser and dry-run on the server before anything is saved. Rows without coordinates inside Nigeria, or with a malformed code, are skipped and listed by line.
- **Matching.** Units are upserted by code. States, LGAs and wards are created from the code when they're new. Each ward's centre is recalculated from its units.
- **Deletion.** Nothing is deleted, because incidents point at units.

Many public copies of INEC's list have no coordinates. Those rows can't be loaded: geocode them first.

## Not built

- No link to INEC's systems (IReV, BVAS).
- No connectors for Ushahidi, KoBo or similar tools. They can take the CSV or GeoJSON, or a webhook relay.
