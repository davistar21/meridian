# Noah: trust, crypto and evidence

**Mission:** make every report provably from an accredited observer, provably unaltered, and impossible to link back to a person, then turn incidents into evidence packs a court can examine.

You own everything that signs, verifies, encrypts or proves. The frontend calls your code; it never re-implements crypto.

Read first: `docs/PRD.md` (§4 flows, §7 security), `packages/core/src/contracts/`, `CONTRIBUTING.md` (how to add an endpoint).

**Team deadline: 6 Dec.** Everything below is built by 6 Dec; 7–14 Dec is fine-tuning (real-phone testing, fixes, evaluation runs, rehearsals) before Demo Day on 15–16 Dec. Anything marked "else fine-tuning week" is the first thing to slip if a day runs out.

## What you own

| Area                                                              | Paths                                                                                                                       |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Shared crypto helpers (used by the frontend, server and verifier) | `packages/core/src/crypto/**`                                                                                               |
| Accreditation, escrow, pseudonyms                                 | `apps/web/src/server/trust/**`, `app/api/observers`, `app/api/enrolment-codes`, `app/api/pseudonyms`, `app/api/issuer-keys` |
| Ingest: uploads and report submission                             | `apps/web/src/server/ingest/**`, `app/api/uploads`, `app/api/reports`                                                       |
| Custody log                                                       | `apps/web/src/server/custody/**`                                                                                            |
| Evidence packs and certificates                                   | `apps/web/src/server/evidence/**`, `app/api/evidence-packs`, `app/api/incidents/[id]/evidence-packs`                        |
| Offline verifier                                                  | `tools/verifier/**`                                                                                                         |
| Unseal CLI                                                        | `apps/web/scripts/unseal.ts`                                                                                                |

Changes to anything under `crypto/` or `trust/` need Demilade's review as well as yours (CODEOWNERS).

## Mocks: no longer needed

The frontend now mocks your endpoints itself (see `docs/frontend.md`), so skip fixture endpoints and go straight to the real ones below. Never change a response shape without updating `packages/core` first and telling the frontend.

## PRD v0.4 changes (4 Dec): please read first

Every report now names **one place** (a polling unit or collation centre) and **one incident type**, chosen by the observer (PRD §4 F2–F3).

- [x] **Manifest:** `placeId` and `observerType` go inside the signed manifest, so neither can be changed after capture without breaking the signature. `observerType` becomes required ("other" plus a note is allowed).
- [x] **Ingest:** reject a report whose place is not inside the pseudonym's ward (reason `place_outside_ward`). Pass `placeId` and the type to `assignReportToIncidentInTx`.
- [x] **Pseudonyms stay per ward per day.** No change to your blind-signing design. Per-unit pseudonyms would shrink each observer's anonymity set to one or two people.
- [x] **Duress:** the flag carries the ward and last place only, never anything that links to escrow.

**Status 4 Dec: nothing from this list is on GitHub yet.** Demilade is blocked on `recordAccess()`, and the capture screen is blocked on the crypto helpers. Small PRs today beat one large one on the 6th.

## Work list

### 1. Crypto helpers in `packages/core/src/crypto` (P0, by 3 Dec)

The frontend's capture screen and the officer's enrolment screen call these directly, so they must run in the **browser** (WebCrypto only, no Node APIs) as well as on the server.

- [x] `canonicalJson(value)`: RFC 8785 (JCS). Test against the RFC's published examples.
- [x] `chainStep(prev, mediaSha256, sensorDigest)` and `verifyChain(chunks)`, starting from 32 zero bytes (see `ChunkEntry` in contracts).
- [x] `sha256Hex(bytes)`, base64url encode/decode.
- [x] `generateDeviceKey()` (ECDSA P-256, **non-extractable**), `exportPublicJwk`, `signManifest(key, manifest)`, `verifyManifest(signed)`.
- [x] Blind RSA (RFC 9474) client side: `blind(message, issuerPublicKey)`, `finalize(...)`; server side: `blindSign`, `verify`. Pick a maintained library (e.g. Cloudflare's `@cloudflare/blindrsa-ts`); check it's still maintained and record the choice in an ADR.
- [x] Escrow (officer's browser): `sealIdentity(identityJson, custodianPublicKeys)` → AES-256-GCM ciphertext + 2-of-3 Shamir shares, each encrypted to its custodian. And `unsealIdentity(ciphertext, twoDecryptedShares)` for the CLI.
- [x] Every function has unit tests, including tampering tests (flip one byte → verification fails).

### 2. Accreditation and pseudonyms (P0, by 4 Dec)

- [x] Tables: `escrow_records`, `custodian_keys`, `issuer_keys` (one RSA key pair per ward per election date; private key encrypted at rest with a key from env), `enrolment_codes` (single use, expiring, **unique on escrow + ward + date**).
- [x] `POST /api/observers` (accreditation_officer): store the sealed record, return `escrowId`. Server never sees plaintext.
- [x] `POST /api/enrolment-codes` (accreditation_officer): refuse a second code for the same observer, ward and date (409).
- [x] `POST /api/pseudonyms/redeem` (no session): consume the code, blind-sign. Never log the blinded message.
- [x] `GET /api/issuer-keys/:id` (public).
- [x] Custodian key registration (admin): register the three custodians' public keys.

### 3. Ingest (P0, by 5 Dec)

- [x] `POST /api/uploads` (pseudonym credential): verify the credential, then return a write-only upload URL from `BlobStore`. Blob keys must not contain anything identifying.
- [x] `POST /api/reports` (pseudonym credential): verify pseudonym signature, ward and date match the issuer key, device signature over JCS(manifest), chain consistency, timestamps within the election window, and that the blobs exist with the declared size. On success store the report and enqueue `verify_media` and `analyse_report` jobs for Demilade's worker; on failure return `rejectionReason`.
- [x] Rate limit: 50 reports per pseudonym per day (B8), returning `rate_limited`.
- [x] Store the device public key's thumbprint with each report. Demilade's collusion flag uses it.
- [x] Never store or log IP, user agent or the raw credential beyond what verification needs. The privacy guard test must stay green.

### Worker handoff: `verify_media` payload

Enqueue one job per submitted report, after the report row commits:

```ts
import { VerifyMediaJob } from "@meridian/core";
import { enqueue } from "@/server/jobs/enqueue";

await enqueue(
  tx,
  "verify_media",
  VerifyMediaJob.parse({
    media: {
      blobKey: mediaBlobKey,
      sha256: signedManifest.manifest.media.sha256,
      byteLength: signedManifest.manifest.media.byteLength,
    },
    chunks: signedManifest.manifest.chunks.map((chunk) => ({
      index: chunk.index,
      byteLength: chunk.byteLength,
      mediaSha256: chunk.mediaSha256,
    })),
    sensorLogBlobKey,
    sensorLogSha256: signedManifest.manifest.sensorLog.sha256,
    sensorLogByteLength: signedManifest.manifest.sensorLog.byteLength,
  }),
);
```

Do **not** add location, pseudonym, note or device identity: `VerifyMediaJob` is
strict and rejects unknown fields. The worker downloads the blobs, checks the
whole-file SHA-256 and size, recomputes every chunk hash, and stores
`VerifyMediaResult` on the job (`ok`, `reason`, computed digests,
`chunksVerified`). `ok: false` is permanent and becomes your rejection reason;
transient storage errors retry with backoff.

### Worker handoff: `analyse_report` payload

Enqueue this in the same transaction that calls `assignReportToIncidentInTx`,
so the worker always finds the `incident_reports` row. If the row is missing the
worker retries with backoff rather than dropping the analysis.

```ts
import { AnalyseReportJob } from "@meridian/core";

const voiceNoteMimeType = "audio/webm"; // from the voice-note upload record

await enqueue(
  tx,
  "analyse_report",
  AnalyseReportJob.parse({
    reportId,
    captureType: signedManifest.manifest.captureType,
    media: {
      blobKey: mediaBlobKey,
      mimeType: signedManifest.manifest.mimeType,
    },
    sensorLogBlobKey,
    keyframeBlobKeys: [], // optional; add extracted keyframe keys later
    note: body.note?.text,
    voiceNote: body.note?.voiceNoteBlobKey
      ? { blobKey: body.note.voiceNoteBlobKey, mimeType: voiceNoteMimeType }
      : undefined,
    observerType: body.observerType ?? null,
    context: {
      // Compute with PostGIS. Never put the exact point in this payload.
      distanceToWardM,
      capturedAt: signedManifest.manifest.startedAt,
      electionWindow: { start: electionWindowStart, end: electionWindowEnd },
      clockJumpMs,
    },
  }),
);
```

`distanceToWardM` may be `null` when there is no GPS fix; that signal becomes
`inconclusive`. `clockJumpMs` is the absolute difference between the manifest's
wall-clock duration and the sensor log's monotonic duration. If a voice note is
present and no transcript was supplied, the worker transcribes it with whisper
when `TRANSCRIBER=whisper`. The classifier sees note, transcript and keyframes
only, never GPS or the pseudonym. The result stored on the job is
`AnalyseReportResult` without transcript text.

### Incident handoff: `assignReportToIncidentInTx`

When a report is stored (or after analysis), pass one strict snapshot to
Demilade's clustering function. Call it inside your ingest transaction so the
report row and incident membership commit together:

```ts
import { IncidentReportSnapshot } from "@meridian/core";
import { assignReportToIncidentInTx } from "@/server/incidents/cluster";

const snapshot = IncidentReportSnapshot.parse({
  reportId,
  status: "verified", // or "analysed" after write-back
  captureType: signedManifest.manifest.captureType,
  capturedAt: signedManifest.manifest.startedAt,
  wardId,
  location: signedManifest.manifest.location
    ? {
        point: {
          lat: signedManifest.manifest.location.lat,
          lng: signedManifest.manifest.location.lng,
        },
        accuracyM: signedManifest.manifest.location.accuracyM,
      }
    : null,
  observerType: body.observerType ?? null,
  liveness: null, // fill after analyse_report writes back
  classifier: null,
  duress: body.duress,
  pseudonymHash: sha256Hex(verifiedPseudonym), // hash, never the credential
  deviceThumbprint, // stable public-key thumbprint you already store
  mediaBlobKey,
});

await assignReportToIncidentInTx(tx, snapshot);
```

The snapshot is `.strict()`: never pass the raw pseudonym, note, IP, user agent
or identity. `incident_reports.report_id -> incident_id` is the mapping your
evidence packs need; do not duplicate it. If you call after the transaction
commits, use `assignReportToIncident(db, snapshot)` instead. The schema and
clustering policy are in `docs/demilade.md`.

### 4. Custody log (P0, by 5 Dec)

- [x] Append-only table where each entry has `prev_hash` and `hash = SHA256(prev_hash ‖ JCS(entry))`; a DB trigger or revoked UPDATE/DELETE permissions stop edits.
- [x] `recordAccess(db, { actorUserId, action, subject })`: Demilade calls this whenever someone views a precise location or media. Expose it early (by 3 Dec) even if storage is simple, so he isn't blocked.
- [x] `verifyCustodyLog()` plus a test that tampering breaks it.

### 5. Evidence packs (P0, by 6 Dec)

- [x] `POST /api/incidents/:id/evidence-packs` (legal): enqueue a `build_evidence_pack` job (you can build it in Node; it doesn't have to be the Python worker).
- [x] Pack contents: original media, manifests and signatures, sensor logs, verification report, AI output labelled decision support, the custody log slice, draft Section 84 certificate (PDF), and `pack.json` listing every file's hash.
- [x] `GET /api/evidence-packs/:id`; `POST /api/evidence-packs/:id/certificate` (legal) records the officer's attestation and seals the pack hash into the custody log.
- [ ] Coordinate the certificate wording with whoever does the legal check (PRD §14 Q4).

### 6. Offline verifier (P0, by 6 Dec, else fine-tuning week)

- [x] `tools/verifier`: a CLI (`pnpm verify pack.zip`, or the standalone `meridian-verify.mjs`) that checks with no network: file hashes, manifest signatures, chain, every video piece, pseudonym signature against the bundled issuer key (with stamp serial codes and an optional `--official-keys` list). It names the exact chunk that fails.
- [ ] TO-DO: static web page version (same checks; `src/verify.ts` is browser-safe).
- [ ] TO-DO: publish to npm for `npx meridian-verify` (team decision).
- [x] Demo step 7 (edit one byte, watch it fail) must work.

### 7. Unseal CLI (P1, by 6 Dec, else fine-tuning week)

- [x] `pnpm unseal <escrowId>`: prompts for two custodians' private keys, decrypts locally, prints the identity, and writes an `unseal` entry to the custody log. No web endpoint, ever.
- [x] `pnpm custodian-key <A|B|C>`: each keyholder makes their key pair on their own computer; private half saved to a plain file (by decision), public half printed for the admin.

### 8. Real staff auth (P1, after Demo Day unless time allows)

Demilade owns this (see his doc). Review it, since it guards your endpoints.

## Handoffs

| You give                                                                                        | To                                    | By    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------- | ----- |
| Crypto helpers usable in the browser                                                            | Frontend (capture, enrolment screens) | 3 Dec |
| `recordAccess()`                                                                                | Demilade                              | 3 Dec |
| Reports in the DB + `verify_media` / `analyse_report` jobs queued, device-key thumbprint stored | Demilade                              | 5 Dec |

| You need                                                | From              | By                                                 |
| ------------------------------------------------------- | ----------------- | -------------------------------------------------- |
| Incident IDs and incident → reports mapping for packs   | Demilade          | Built: call `assignReportToIncidentInTx` at ingest |
| `verify_media` job result (media hash matches manifest) | Demilade's worker | Done (PR #5)                                       |
| `analyse_report` result in `incident_reports`           | Demilade's worker | Done; enqueue after `assignReportToIncidentInTx`   |

## Done means

Contract-valid responses, unit tests for logic, an integration test per endpoint, no PII in logs, the privacy guard green, and the demo steps you own (1, 3, 7, 8) working on a real phone.
