# Frontend plan

Owner: you. Four stages; when stage 4 is done, the frontend is complete.

**Team deadline: 6 Dec.** The team agreed to finish building by 6 Dec, a week ahead of the hackathon's 13 Dec close, so 7–14 Dec is for fine-tuning the idea, testing on real phones and rehearsing before Demo Day (15–16 Dec). That makes this one stage per day, so each stage lists what gets cut first if the day runs out.

Design source: the [UI concept board](https://claude.ai/artifact/KoBJkoUUCrmrxyh65XJ3ui) (cobalt `#173CA6`, saffron `#F2A93B`, Geist, Geist Mono, Playfair Display). Backend contracts: `packages/core/src/contracts`.

| Stage                           | Dates    | Outcome                                                                       |
| ------------------------------- | -------- | ----------------------------------------------------------------------------- |
| 1. Foundations                  | 2 Dec    | Tokens, components, API client with mocks, security baseline, both app shells |
| 2. Situation room               | 3 Dec    | Sign in, incidents list and map, incident detail and review, user admin       |
| 3. Observer app                 | 4–5 Dec  | Enrol, live capture with hash chain, outbox, duress decoy, installable PWA    |
| 4. Accreditation, legal, finish | 6 Dec    | Accreditation, evidence packs, public pages, languages, hardening, demo-ready |
| Fine-tuning                     | 7–14 Dec | Real-phone testing, fixes, swapping mocks for real endpoints, rehearsals      |

**Why the situation room before the observer app:** Demilade's backend for it is already mostly real, while the observer app depends on Noah's crypto and ingest, which don't exist yet. Building the dashboard first means real integration early, and gives Noah time.

---

## How mocking works

One rule: **screens never know whether data is mocked.** They call a typed API client; the client either calls the real endpoint or a local mock.

```
apps/web/src/lib/api/
  client.ts        fetch wrapper: same-origin, JSON, parses the error envelope,
                   validates every response with the Zod contract from @meridian/core
  endpoints/*.ts   one function per endpoint, typed by its contract
  mocks/*.ts       fixtures for endpoints that don't exist yet, validated by the same contracts
  mode.ts          per-endpoint switch: "real" | "mock", from NEXT_PUBLIC_API_MOCKS
```

- `NEXT_PUBLIC_API_MOCKS=noah` turns on the mocks for every endpoint Noah owns; `all`, `none` or a comma list also work.
- Every mock response is parsed by the contract, so if a contract changes, the mock fails its test instead of silently drifting.
- Screens showing mock data get the dashed violet "Mock data" outline, whether the mock is ours or the backend's (`x-meridian-mock: 1`).
- **A production build refuses to start with any mock switched on.** A build-time check fails if `NEXT_PUBLIC_API_MOCKS` is set when `NODE_ENV=production`.

### Endpoint status today (2 Dec) and what the frontend does

| Endpoint                                                                 | Owner    | Today                                        | Frontend until it's real                                                  |
| ------------------------------------------------------------------------ | -------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| `/api/auth/login`, `logout`, `me`                                        | Demilade | **Real** (argon2id, TOTP, same-origin check) | Use it                                                                    |
| `/api/users`, `/api/users/:id`                                           | Demilade | **Real**                                     | Use it                                                                    |
| `/api/geo/*` incl. `locate`                                              | Demilade | **Real**                                     | Use it                                                                    |
| `/api/incidents`, `/:id`, `/:id/reviews`                                 | Demilade | Real (seeded demo data)                      | Use it; no mock outline                                                   |
| `/api/public/summary`                                                    | Demilade | Backend mock                                 | Use it                                                                    |
| `/api/observers`, `/api/enrolment-codes`                                 | Noah     | Missing                                      | Our mock                                                                  |
| `/api/pseudonyms/redeem`, `/api/issuer-keys/:id`                         | Noah     | Missing                                      | Our mock: returns a fake credential                                       |
| `/api/uploads`                                                           | Noah     | Missing                                      | Our mock: keeps the file in memory, returns a fake blob key               |
| `/api/reports`                                                           | Noah     | Missing                                      | Our mock: accepts, returns `received`, flips to `verified` after 3 s      |
| `/api/evidence-packs/*`, certificate                                     | Noah     | Missing                                      | Our mock with a building → ready sequence                                 |
| Access log                                                               | Noah     | Missing                                      | Our mock                                                                  |
| `@meridian/core` crypto (hash chain, signing, blind RSA, escrow sealing) | Noah     | Missing                                      | A `CaptureCrypto` interface with a temporary implementation (see stage 3) |

**Action for Noah:** his first deliverable should be `core/crypto` plus real `/api/pseudonyms/redeem`, `/api/uploads` and `/api/reports`. Those unblock the demo's most important flow. Agree a date with him today.

---

## Security from day one

These apply to every stage. Each has a test or a lint rule where possible, so they can't quietly slip.

**The browser**

1. **Strict Content-Security-Policy with nonces**, set in `src/proxy.ts`: `default-src 'self'`; scripts only with a per-request nonce and `'strict-dynamic'`; no `unsafe-eval` in production; `connect-src 'self'` plus the blob-storage origin only; `img-src 'self' blob:`; `media-src 'self' blob:`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'none'`. Style with Tailwind classes, not `style=` attributes, so styles need no `unsafe-inline` either.
2. **Nothing third-party at runtime.** Fonts self-hosted through `next/font` (no Google requests from observers' phones), no analytics, no CDN scripts, **no third-party map tiles**: a tile server would learn which areas analysts are looking at, which leaks incident locations. The map is drawn from our own ward and polling-unit data.
3. **No raw HTML.** `dangerouslySetInnerHTML` is banned by lint; everything renders as text through React.
4. **Validate every API response** with its contract before it reaches a component.
5. **No sensitive data in URLs.** Incident IDs are fine; coordinates, codes, pseudonyms and names never go in a path or query string (URLs end up in logs and history).

**Staff (situation room)** 6. **Sessions live in HttpOnly cookies set by the server.** No tokens in `localStorage`, ever. All calls are same-origin, which also satisfies Demilade's Origin check against CSRF. 7. **Role checks in the UI are convenience only.** The server enforces access; the UI just hides what the role can't use. 8. **Precise locations stay on screen, never in storage.** Don't cache exact coordinates in browser storage or the service worker; they're shown only when the API returns `precision: "exact"`. 9. **Session expiry is visible.** A warning before the 1-hour idle timeout, and a clean return to sign-in.

**Observers (capture app)** 10. **No personal data on the phone.** The app holds a pseudonym credential, a device key and queued reports, nothing else. 11. **The outbox is encrypted at rest.** AES-GCM with a non-extractable key derived from the observer's PIN (PBKDF2); queued items are wiped once the server confirms receipt. 12. **Live capture only.** No `<input type="file">` anywhere in the capture app (a lint rule enforces it). 13. **Ask for permissions just in time**, each with a plain explanation: camera when recording, location when capturing, motion sensors on first capture. 14. **The service worker caches static assets only**, never API responses, and is scoped to `/capture`. 15. **No `console.log` of data** in production (lint rule), and no error reports that include request bodies.

**Process** 16. Every new dependency is reviewed (is it needed, maintained, small?). Lockfile committed. Synthetic data only in fixtures, screenshots and demos.

---

## Stage 1: Foundations (2 Dec)

If the day runs short, cut: Toast, Skeleton and Dialog (use simple fallbacks), and the non-English message files (keys only).

Goal: everything later stages build on, so each screen afterwards is mostly assembly.

- [ ] **Tokens:** brand, neutral and status colours as CSS variables in `globals.css`, exposed to Tailwind v4 through `@theme`, using the board's names (`--primary`, `--secondary`, `--ink`, `--ink-2`, `--line`, `--ground`, `--pass`, `--flag`, `--duress`…). Radii 6/10/14, spacing on a 4 px grid.
- [ ] **Fonts with `next/font`:** Geist and Geist Mono everywhere, Playfair Display loaded only by the dashboard layout. Check Geist renders ɓ ɗ ƙ and ọ̀ ẹ́ on a real Android phone; note any fallback.
- [ ] **Shells:** `(capture)/layout.tsx` (phone-first, neutral metadata: title "Notes") and `(dashboard)/layout.tsx` (top nav, role badge). Separate layouts, so neither loads the other's code.
- [ ] **Components** in `src/components/ui`, each with variants, states (hover, focus, disabled, loading, error) and keyboard support: Button, Field (label always visible), Select, Textarea, StatusBadge (pass / flag / inconclusive / multi-witness / duress / mock: colour + icon + word), HashText (mono, truncated, copy button), Card, Banner, Table, Dialog, Toast, EmptyState, Skeleton.
- [ ] **API client and mocks** as described above, with tests that every fixture parses.
- [ ] **Security baseline:** CSP in `proxy.ts`, lint rules (`eslint-plugin-react`, `react-hooks`, `jsx-a11y`, `@next/eslint-plugin-next`, plus bans on `dangerouslySetInnerHTML`, `console`, and file inputs under `(capture)`), the production mock guard.
- [ ] **Testing:** Vitest + Testing Library for components; Playwright with desktop and mobile Chrome projects; `@axe-core/playwright` with zero violations as the bar.
- [ ] **Languages scaffold:** a small typed message catalogue (`messages/en.ts` first; Pidgin, Hausa, Yorùbá, Igbo files with the same keys). No hard-coded copy in components.

**Done when:** a sample page renders every component in both themes of use (light, night), passes axe, the CSP is enforced with no console violations, and a mocked call shows the mock outline.

## Stage 2: Situation room (3 Dec)

If the day runs short, cut: the map (the list is enough for the demo), the access log, and the session-timeout warning (expiry still works server-side).

PRD v0.4 (4 Dec) reshapes this stage: an incident is one place + one type + one day, and a review is three questions with one outcome. Build to v0.4, not to the 3 Dec shapes.

- [x] **Sign in** (real, PR #9): email, password and code in one step; our own error copy; server-side guard on every page.
- [ ] **Session handling:** idle-timeout warning (sign out is done).
- [ ] **Incident queue** (real backend): one row per incident showing place name and INEC code, type, witness count, check results and time. Order: duress, then witnesses, then oldest. Filters: state, LGA, ward, place type, incident type, outcome. Refresh every 15 s with a visible "updated 10:44".
- [ ] **Map (2D):** markers per place, not per ward. Colour + shape by status, keyboard-focusable markers, list ↔ map selection kept in sync.
- [ ] **Review screen** (real backend):
  - the media, and the checks in plain words (signed, live capture, on election day, GPS distance to the place, independent witnesses);
  - the observer's type, with a classifier hint only when it disagrees;
  - the three questions: credible?, type (keep or correct)?, one outcome (escalate with "escalated to", publish, send to legal, record only, dismiss with reason);
  - history.

  Exact location only when the API returns it, with "this view is logged".

- [ ] **3D overview** (P1, fine-tuning week if needed): incident counts per place as columns over the state. Pick a WebGL map library that runs under our CSP (no `unsafe-eval`; worker from our own origin).
- [ ] **Users and roles** (real): list, invite, change role, disable, with confirmation dialogs.
- [ ] **Access log** (our mock until Noah).
- [ ] States for every screen: loading skeleton, empty, error with retry, offline banner.

**Done when:** an analyst can sign in, find a flagged or duress incident, open it, watch the media and confirm it; an admin can manage users; Playwright covers both paths.

## Stage 3: Observer app (4–5 Dec)

Two days because it's the heart of the demo. Day 1 (4 Dec): welcome, PINs, enrol, home, live capture with the hash chain. Day 2 (5 Dec): describe and send, encrypted outbox, duress decoy, PWA install.

If time runs short, cut: voice notes, photo mode's motion burst, Background Sync (keep "retry when the app opens"), and the dim-screen button.

This is the heart of the demo. Built behind a `CaptureCrypto` interface so Noah's real implementation drops in without screen changes:

```ts
interface CaptureCrypto {
  generateDeviceKey(): Promise<DeviceKey>; // non-extractable ECDSA P-256
  chainStep(prev, chunkBytes, sensorDigest): Promise<Hex>;
  signManifest(key, manifest): Promise<SignedManifest>;
  blindPseudonym(issuerKey): Promise<BlindingState>;
  finalizePseudonym(state, blindSignature): Promise<PseudonymCredential>;
}
```

The temporary implementation does real SHA-256 chaining and real ECDSA signing with WebCrypto (both are a few lines), and fakes only the blind-signature steps. Swap it for `@meridian/core/crypto` the day Noah ships it.

- [ ] **Welcome and permissions:** what the app does, what it never collects, then permission prompts one at a time.
- [ ] **PINs:** set a PIN and a duress PIN; the PIN derives the outbox key.
- [ ] **Enrol** (our mock): scan the QR with the browser's `BarcodeDetector` (Android Chrome), typed-code fallback, stores the credential encrypted.
- [ ] **Home:** ward and day, nearest polling unit (real `/api/geo/locate`), record and photo buttons, outbox summary, offline banner.
- [ ] **Live capture:** `getUserMedia` (rear camera, 480p), `MediaRecorder` with 2 s chunks, each chunk hashed into the chain as it arrives (in a Web Worker so recording never stutters), motion and GPS sampled alongside, sealed-chunk progress bar, dim-screen button. Photo mode = one chunk plus a 1 s motion burst.
- [ ] **Describe and send:**
  - **place**: deployed polling unit preselected; search other units and collation centres in the ward by name or INEC code;
  - **incident type** from the INEC-mapped checklist (required; "Other" needs a note);
  - note and optional voice note;
  - sign the manifest (place and type inside it), then queue.
- [ ] **Outbox** (our mock for uploads and reports): encrypted IndexedDB queue, resumable uploads, Background Sync on Android, manual retry, statuses waiting → uploading → sent / rejected with reason; wipe on confirmed receipt.
- [ ] **Duress decoy:** duress PIN opens the working calculator; uploads continue while the app is open; optional silent flag on the next report.
- [ ] **PWA:** manifest with neutral name "Notes" and plain icon, Serwist service worker scoped to `/capture`, static assets only.
- [ ] **Low-end phone budget:** under 150 KB of JavaScript (gzipped) for `/capture`; no dropped frames at 480p on a 2 GB RAM phone. Test on the cheapest phone you can borrow.

**Done when:** on a real Android phone, an observer can enrol, record in airplane mode, see it queue, reconnect and watch it send, and the duress PIN shows the calculator.

## Stage 4: Accreditation, legal, finish (6 Dec)

6 Dec is the team's finish line for building. Anything in this stage that doesn't fit moves into the fine-tuning week (7–14 Dec), in this order of importance: accreditation and enrolment codes, evidence packs and certificate, hardening checks, verify page, languages, public summary and about pages.

If the day runs short, cut first: public summary, Hausa/Yorùbá/Igbo translations (ship English and Pidgin), and the verify page (demo Noah's CLI instead).

- [ ] **Register observer** (our mock until Noah): identity sealed in the officer's browser before sending (through the same crypto interface), custodian A/B/C shown, sample-data warning.
- [ ] **Issue enrolment code:** observer, ward, day → QR plus typed code, expiry countdown, deployments list.
- [ ] **Evidence packs** (our mock until Noah): list, build status, contents with hashes, download, draft certificate with saffron fill-in fields, attestation checkbox, sign.
- [ ] **Verify a pack:** page wrapping Noah's offline verifier, showing each check and the exact failing chunk.
- [ ] **Public summary** and **about and privacy** pages (plain-language NDPA notice).
- [ ] **Languages:** Pidgin complete; Hausa, Yorùbá and Igbo for the capture app's core flow, reviewed by native speakers.
- [ ] **Hardening:**
  - flip every mock to real that exists; list any that don't in the demo notes
  - axe zero violations on every screen; keyboard-only run of both apps
  - Lighthouse PWA and performance checks on `/capture`
  - CSP report-only run shows no violations; then enforce
  - security checklist above walked line by line
- [ ] **Demo:** Playwright scripts for the 9 demo steps in the PRD, run twice in a row on the real phone; screenshots for the video.

**The frontend is complete when:** all 26 screens from the board are built with loading, empty, error and offline states; every flow in the PRD demo script works on a real low-end phone; no mock is left except for endpoints the backend hasn't shipped (each listed by name); and every security item above is in place.

---

## Risks and how we handle them

| Risk                                     | Plan                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| Noah's endpoints arrive late             | Our mocks keep the frontend moving; escalate on 3 Dec if `core/crypto` has no date         |
| `BarcodeDetector` missing on some phones | Typed-code fallback is built from the start                                                |
| Recording stutters on cheap phones       | Hash in a Web Worker; if still slow, hash after recording stops (the PRD's fallback)       |
| Background Sync doesn't fire             | The outbox retries whenever the app opens or comes online; manual "send now"               |
| Geist lacks a glyph                      | Fallback font stack, checked in stage 1                                                    |
| One person, four stages in five days     | Each stage lists what to cut first; unfinished items move to the 7–14 Dec fine-tuning week |
