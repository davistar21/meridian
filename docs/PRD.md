# Meridian PRD

|                   |                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Status            | **Draft v0.3** (28 Nov 2026). Selected team. Building for real use in the Jan/Feb 2027 elections, not only for Demo Day. |
| Team              | You (setup + frontend), Noah and Demilade (backend: everything the frontend needs)                                       |
| Event             | #AI4Elections Hackathon. Tracks 5 (Observation & Citizen Accountability) and 4 (Cybersecurity & Resilience)              |
| Build sprint      | 28 Nov – 13 Dec 2026 (16 days)                                                                                           |
| Demo Day / Finale | 15–16 Dec 2026, Lagos                                                                                                    |

**[DECIDE]** marks a call the team still has to make; **[VERIFY]** marks a fact to check before we rely on it.

### Glossary

- **CSO:** civil society organisation. Non-profits such as Yiaga Africa, The ICIR and KDI that recruit, train and deploy election observers and run situation rooms. They are Meridian's customers.
- **Situation room:** the CSO's operations centre where reports arrive and analysts decide what to escalate.
- **Observer:** a CSO volunteer, NYSC corps member or journalist reporting from a polling unit (PU) or collation centre.
- **Escrow:** a locked box no single person can open (see F1).
- **Pseudonym:** an anonymous, CSO-signed ID an observer uses for one ward on one election day (see F1).

---

## 1. Problem

Observers witness ballot snatching, prefilled result sheets, BVAS failures and collation disruptions. Two things go wrong:

1. **Their evidence is weak.** Videos have no provenance, recycled clips from past elections flood situation rooms, and tribunals reject electronic evidence that lacks a Section 84 Evidence Act foundation.
2. **They are exposed.** Tools that tie a report to a name and phone number put the reporter in physical danger.

Meridian gives them **evidence that can be trusted, from a reporter who cannot be identified**, plus a situation-room dashboard that turns a flood of reports into corroborated incidents.

## 2. Goals and non-goals

### Goals (hackathon)

- G1. Capture a photo or video live on a low-end Android phone, offline if necessary, with a tamper-evident hash chain and a device signature.
- G2. Prove a report came from an observer accredited for that ward without the server learning which observer.
- G3. Flag likely recycled or screen-filmed footage, with an honest confidence.
- G4. Triage and cluster reports in a dashboard; a human confirms every AI suggestion.
- G5. Export an evidence pack with a **draft** Section 84 certificate for the CSO's responsible officer to sign.
- G6. Ship the required deliverables: working prototype, methodology doc, evaluation with honest limitations, privacy/security note, 2-minute video.

### Goals (real use, Jan–Feb 2027)

- R1. **Production engineering from day one:** shared typed contracts, tests on all crypto and verification code, CI that blocks merges, migrations, structured logs with no PII, error monitoring.
- R2. **Ready for the Development Hub's security review:** written threat model, dependency audit, our own security review before the organisers' penetration test, a DPIA template a CSO can fill in.
- R3. **Operable by a CSO without us:** one-command deploy, a runbook (enrolment day, election day, after the election), backups, key rotation.
- R4. **A named pilot partner** using it with real observers in at least one state on 16 Jan 2027.

### Non-goals

- No native Android or iOS app. **PWA only**, installed from the browser.
- No integration with live INEC systems (IReV, BVAS). The rules forbid it.
- No result tallying or EC8A OCR.
- No public, precise incident map.
- No claim that our output is "admissible". Only a court decides that. We say _built to support a Section 84 foundation_.

## 3. Users

| Persona                          | Need                                                                       | Surface                |
| -------------------------------- | -------------------------------------------------------------------------- | ---------------------- |
| **Field observer**               | Report fast, stay anonymous, work with no signal, hide the app if searched | Capture (PWA)          |
| **CSO accreditation officer**    | Enrol vetted observers and issue pseudonyms per ward                       | Admin                  |
| **Vetted analyst**               | See incidents with precise location, check corroboration, escalate         | Dashboard              |
| **Situation-room volunteer**     | Help triage without seeing precise locations                               | Dashboard (restricted) |
| **CSO legal officer**            | Produce and sign evidence packs                                            | Export                 |
| **Escrow custodians**            | Unmask an identity only on a court order                                   | Unseal CLI             |
| **Verifier** (judge, journalist) | Check a pack hasn't been altered                                           | Offline verifier       |

## 4. Core user flows

### F1. Accreditation (before election day)

1. The CSO officer vets the observer in person or via NIN + OTP. This is the CSO's process; Meridian records the outcome. Demo uses synthetic identities.
2. **Identity escrow.** The observer's real details (name, NIN, phone) are encrypted. The key is cut into 3 pieces (Shamir secret sharing), and any 2 open it. The server stores only the locked box and an opaque `escrow_id`. No one at the CSO, on our team, or who hacks the server can unmask an observer alone. The product calls the holders Custodian A/B/C; the runbook recommends:
   - **A:** the CSO's data protection officer
   - **B:** an independent lawyer outside the CSO
   - **C:** a sealed offline backup in the CSO's safe
3. The phone generates a **device key** (WebCrypto ECDSA P-256, non-extractable) for signing captures.
4. **Pseudonyms.** For each ward and election day the observer is deployed to, the phone generates a random pseudonym, and the CSO **blind-signs** it with that ward's issuer key (RSA blind signatures, RFC 9474). The CSO enforces **one pseudonym per observer per ward per day**, so it knows _that_ Ada got one for Ward 04 on 16 Jan, but never _which_ one.

### F2. Capture (election day)

1. The observer opens the app and takes a **photo or video**. Only the live camera is used; there is no file picker anywhere.
2. **Video:** MediaRecorder emits a chunk every 2 s, each hashed into a chain: `h_i = SHA256(h_{i-1} ‖ SHA256(chunk_i) ‖ sensor_digest_i)`. **Photo:** treated as a single chunk, with about 1 s of motion data around the shutter.
3. Sensor telemetry is recorded alongside: GPS, accelerometer and gyroscope at about 60 Hz, a monotonic clock.
4. On stop, the device key signs the chain head and a manifest. The observer may pick an incident type and add a voice or text note.
5. The package is encrypted into IndexedDB and uploaded when there's signal. Media goes **directly to blob storage** through a short-lived upload URL; the API receives only the manifest. The report carries the pseudonym and its signature.
6. **Duress mode.** A second PIN opens a believable decoy (a calculator or an empty notes app) with no reports or camera. Queued uploads continue while the app is open; optionally a silent "observer may be at risk" flag goes to the situation room and local copies are wiped after upload. The installed app uses a **neutral name and icon** because a PWA cannot hide or change its icon later.

### F3. Triage (situation room)

1. Ingest verifies the pseudonym signature, the ward match, the device signature and the hash chain. Failures are rejected with a reason.
2. Workers run the liveness/spoof checks, transcription and classification, attaching a suggested type, a confidence and a reason.
3. Reports cluster into an incident when they are in the same ward, or within 2 km and 20 min of each other.
4. **Independence rule (hybrid):**
   - **Strict gate:** a cluster counts its witnesses as the number of **distinct valid pseudonyms**. "Multi-witness" needs at least 3. One person cannot fake this, because they can only get one signed pseudonym per ward per day.
   - **Collusion flag:** if one device key appears under two or more pseudonyms (one phone used by several "observers"), those pseudonyms count as one and the analyst sees a flag.
   - **Soft signals, shown but not required:** capture-time spread, different camera angles, liveness passes. No minimum distance: genuine witnesses at the same PU stand metres apart, so a distance rule would reject real corroboration.
   - **Honest limit:** cryptography cannot stop several real observers who agree to lie. Analysts judge that.
5. An analyst confirms or corrects the type and escalates. Nothing is auto-published.

### F4. Evidence export

1. The legal officer selects an incident and generates a pack: original media, chain and manifest, a verification report, sensor summary, the AI output (labelled decision support), the custody log, and a draft Section 84 certificate.
2. The officer signs the certificate. The pack hash goes into an append-only log.
3. Anyone can verify a pack offline with the standalone verifier.

### F5. Unseal (court order only)

Two of three custodians combine their shares in a CLI ceremony to decrypt one identity record. It is logged and impossible from the web UI.

## 5. Requirements

**P0** must ship for the demo, **P1** should ship, **P2** stretch.

### Capture

| ID  | Requirement                                                                               | P   |
| --- | ----------------------------------------------------------------------------------------- | --- |
| C1  | Live camera capture only, photo and video; no gallery or file input                       | P0  |
| C2  | 2 s chunk hash chain + sensor digest; manifest signed with the non-extractable device key | P0  |
| C3  | Encrypted offline queue (IndexedDB), resumable upload direct to blob storage              | P0  |
| C4  | Pseudonym enrolment and use per ward per day                                              | P0  |
| C5  | Works on a 2 GB RAM Android Chrome phone without dropped frames at 480p                   | P0  |
| C6  | Installable PWA with a neutral name and icon                                              | P0  |
| C7  | Duress PIN and decoy screen                                                               | P1  |
| C8  | UI strings in English and Pidgin; Hausa, Yorùbá, Igbo                                     | P1  |
| C9  | SMS fallback: structured incident code, no media                                          | P2  |

### Backend and trust

| ID  | Requirement                                                                                                               | P   |
| --- | ------------------------------------------------------------------------------------------------------------------------- | --- |
| B1  | Ingest verifies pseudonym, ward, device signature and chain; rejects with a reason                                        | P0  |
| B2  | Per-ward issuer keys; blind-signing endpoint for accreditation officers only; one pseudonym per observer per ward per day | P0  |
| B3  | Identity escrow: encrypted records, 2-of-3 Shamir split, unseal CLI                                                       | P0  |
| B4  | No IP addresses or user agents stored with reports                                                                        | P0  |
| B5  | Append-only, hash-linked custody log for every access and export                                                          | P0  |
| B6  | Roles: observer, volunteer, vetted analyst, legal, accreditation officer, admin                                           | P0  |
| B7  | Evidence pack export + standalone offline verifier                                                                        | P0  |
| B8  | Per-pseudonym rate limit (e.g. 50 reports/day)                                                                            | P0  |

### Situation room

| ID  | Requirement                                                                                                                | P   |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --- |
| S1  | Incident list and map: **precise GPS for vetted analysts and legal**, ward level for volunteers; every precise view logged | P0  |
| S2  | Clustering, witness count by distinct pseudonym, collusion flag                                                            | P0  |
| S3  | Incident classification with confidence and reason; analyst confirm/correct                                                | P0  |
| S4  | Liveness/spoof result per report (pass / flag / inconclusive) with the signals behind it                                   | P0  |
| S5  | Draft Section 84 certificate generation                                                                                    | P0  |
| S6  | Public aggregate view (counts per LGA, delayed)                                                                            | P2  |

## 6. AI and detection

Every model output is **decision support** with three states: _pass / flag / inconclusive_.

### 6.1 Incident classification: mock first

- The backend calls an `IncidentClassifier` interface with two implementations, picked by an environment variable:
  - **`mock` (default):** returns the observer's chosen type, or a keyword guess from their note, labelled `mock`. Used in development, CI and tests. Costs nothing.
  - **`claude`:** **Claude Opus 5.5** (`claude-opus-5-5`) with structured outputs, so it must return our taxonomy as JSON with a confidence and a reason. Input: about 6 keyframes plus the note and transcript, never GPS or pseudonym data. **Claude Haiku 5.5** is an option if cost matters more than accuracy. **[DECIDE]**
- Rough cost at list prices: about $0.02 per report on Opus 5.5 and under $0.001 on Haiku 5.5. We switch it on only for the evaluation run and Demo Day.
- **[VERIFY]** whether the hackathon's Azure credits cover Claude on Microsoft Foundry (billed through the Microsoft Marketplace). If not, call the Anthropic API directly; the SDK supports both.
- **Taxonomy (v0):** late opening, BVAS failure / no replacement, over-voting, ballot snatching or destruction, violence or intimidation, vote buying, prefilled result sheet, collation disruption, declaration under duress, other. Each will cite its clause in INEC's 2026 Conduct of Elections guidelines (task in §13).

### 6.2 Transcription

Open-source Whisper (faster-whisper) running in the worker on CPU. It handles English and Pidgin well and Hausa, Yorùbá and Igbo less well. **[VERIFY]** the "SBPN" Nigerian speech model named in the research.

### 6.3 Liveness and recycled-media signals (no AI model, no cost)

1. **Motion consistency:** optical flow vs gyroscope rotation. A real hand-held scene matches; a filmed screen or replayed clip doesn't. Strongest signal, most work.
2. **Screen artefacts:** FFT peaks from Moiré patterns, refresh banding, screen-rectangle detection.
3. **Context checks:** GPS present and plausible for the pseudonym's ward, timestamps inside the election window, no time jumps between chunks.
4. **Known-media match (P1):** perceptual hashes against a seed set of viral clips.

We will not claim "100% detection". A virtual-camera app on a rooted phone can bypass any browser capture, and the evaluation says so.

### 6.4 Evaluation plan

- **Liveness:** about 60 real-scene and 60 screen-replay clips across 5+ phones. Precision/recall per signal and combined, plus the inconclusive rate.
- **Classification:** about 100 scripted, labelled reports run through the real model once. Per-class accuracy and a confusion matrix.
- **Device performance:** dropped frames, CPU and upload time on the cheapest phone.
- **Targets to aim for, not claim:** liveness recall ≥85% at ≤10% false flags; triage accuracy ≥80% on the top 5 classes.

## 7. Privacy and security

### Threat model (summary)

| Threat                              | Mitigation                                                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reporter identified from a report   | Blind-signed pseudonyms; no PII on the server; IP stripping; precise location only for vetted roles                                                                             |
| Reporter identified from location   | Precise GPS only for vetted analysts and legal, every view logged, encrypted at rest, coarsened after the retention window, never public, security desks get the PU not the pin |
| Leaky analyst                       | Vetted analyst is a separate role from volunteers; access logs reviewed after each election day; short sessions                                                                 |
| One person faking several witnesses | One pseudonym per observer per ward per day; device-key collusion flag                                                                                                          |
| CSO insider unmasks an observer     | 2-of-3 escrow with an independent custodian; every unseal logged                                                                                                                |
| Phone seized                        | Encrypted queue, duress PIN, wipe after upload                                                                                                                                  |
| Flooding                            | Per-pseudonym rate limit; signature and chain checks                                                                                                                            |
| Recycled or screen-filmed media     | §6.3 signals; quarantine on flag                                                                                                                                                |
| Evidence altered after upload       | Hash chain, signed manifest, append-only custody log, offline verifier                                                                                                          |
| AI provider sees evidence           | Only keyframes and text, no location or pseudonym; covered in the DPIA                                                                                                          |

### Honest limits

- Keys are **non-extractable but not hardware-attested**: a browser can't prove it runs on a genuine, unrooted phone. Reports are labelled **"device-bound"**.
- An observer's reports on one day in one ward can be linked to each other (same pseudonym), never to their identity, and never across wards or days.
- Background upload after the app is closed works only on Android Chrome (Background Sync), when the browser chooses; not on iOS.

### NDPA 2023

The CSO is the data controller and we are the processor. A real deployment needs a lawful basis, a DPIA, data minimisation and a retention schedule. The demo uses synthetic identities only.

### Section 84 Evidence Act

Section 84(4) contemplates a certificate signed by a person in a responsible position for the device or process, so Meridian produces a **draft** that a named CSO officer signs. **[VERIFY]** the current text, including the Evidence (Amendment) Act 2023, with a lawyer before Demo Day.

## 8. Architecture

**One deployable web app**: Next.js serves the capture PWA, the dashboard and the API. A Python worker runs beside it.

```
 Next.js app (one container)
 ├── /capture     installable PWA (service worker via Serwist, IndexedDB, WebCrypto)
 ├── /dashboard   situation room, admin, legal (role-gated)
 └── /api         route handlers → server/ services (framework-free, unit-tested)
        │                │
        │   short-lived upload URL
        ▼                ▼
 Postgres + PostGIS   Blob storage (Azure Blob; Azurite locally)
 (data, jobs table,         ▲
  custody log)              │
        ▲                   │
        └── Python worker ──┘  (liveness, Whisper, classifier: mock | claude)

 Offline verifier: static page + CLI, sharing packages/core
```

| Choice        | Decision                                                                                                                                                                                                                     | Notes                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Web framework | **Next.js** (App Router), frontend and API in one app                                                                                                                                                                        | Business logic lives in `server/` modules, not in route files, so it's testable and portable                                         |
| Deployment    | **One Next.js container** (standalone output) + worker + Postgres, via Docker Compose on one VM behind Caddy for TLS. Azure if credits come through (unconfirmed; also apply for Azure for Students); any cheap VM otherwise | Not Vercel: serverless limits on body size and duration fight video uploads and long jobs. Media never passes through Next.js anyway |
| Database      | **Postgres + PostGIS in Docker**, Drizzle ORM and migrations                                                                                                                                                                 | Nightly encrypted backup to blob storage                                                                                             |
| Contracts     | **Zod** schemas in `packages/core`, shared by client, server and verifier                                                                                                                                                    | Generates OpenAPI docs                                                                                                               |
| Queue         | Plain Postgres `jobs` table with `SKIP LOCKED`, readable from Node and Python                                                                                                                                                | No extra infrastructure                                                                                                              |
| Worker        | Python (OpenCV, faster-whisper, Anthropic SDK)                                                                                                                                                                               | Its own container                                                                                                                    |
| Tests         | Vitest (unit + integration against a real test DB), Playwright (end-to-end, incl. a mobile viewport)                                                                                                                         |                                                                                                                                      |
| Repo          | pnpm workspace: `apps/web`, `packages/core`, `tools/verifier`, `workers/analysis`                                                                                                                                            |                                                                                                                                      |

**Why one app:** one deploy, one domain (cookies and CORS are simple), shared types with no publishing step, and three people can't afford to run two services. Route-based code splitting keeps the dashboard's code off the observer's phone.

## 9. Team

| Owner               | Area                                                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **You**             | Setup (repo, tooling, CI, Docker, deploy) and the entire frontend: capture PWA, dashboard, admin, legal export screens                                                          |
| **Noah & Demilade** | All backend the frontend needs: API, data model, crypto and trust, worker, evidence packs, verifier. Split in `docs/noah.md` and `docs/demilade.md` (to be written after setup) |

## 10. Timeline

| Dates           | Milestone                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **28–29 Nov**   | Setup done (repo, Docker, CI, contracts v0, seed data); Noah and Demilade start backend                                                        |
| 30 Nov – 3 Dec  | **Walking skeleton:** capture → upload → verify → list in dashboard, end to end with mock pseudonyms and mock classifier                       |
| 4 – 7 Dec       | Real pseudonyms + escrow; offline queue; liveness v1; clustering and independence rule                                                         |
| 8 – 10 Dec      | Evidence pack + verifier + draft certificate; duress mode; record evaluation set; one paid classifier run                                      |
| 11 – 13 Dec     | **Feature freeze 11 Dec.** Fixes, docs (methodology, evaluation, privacy/security), 2-minute video, three demo rehearsals                      |
| 15–16 Dec       | Demo Day / Finale                                                                                                                              |
| 17 Dec – 5 Jan  | Hardening: demo feedback, security self-review, load test (5,000 reports in the first hour of polls), runbook, DPIA template, pilot onboarding |
| 6 – 14 Jan      | Pilot partner enrolment day; dry run with real observers                                                                                       |
| **16 Jan 2027** | Presidential & National Assembly elections: live pilot                                                                                         |
| **6 Feb 2027**  | Governorship & State Assembly elections: second live run                                                                                       |

## 11. Demo script

1. A judge scans a QR code and receives an anonymous ward pseudonym (synthetic enrolment).
2. Film a staged "prefilled result sheet" scene. Show that no gallery option exists.
3. Turn on airplane mode mid-capture; the report queues. Turn it off and it uploads.
4. Film a laptop playing an old clip: flagged as a likely screen replay, with the signals shown.
5. Two teammates report nearby; the incident becomes multi-witness. A fourth report from a teammate's phone under a second pseudonym triggers the collusion flag.
6. The analyst confirms the type; the legal role exports a pack and signs the draft certificate.
7. Edit one byte of the exported video: the offline verifier fails and names the altered chunk.
8. Show the database: no names, phone numbers or IPs.
9. Enter the duress PIN: the decoy screen appears while the queued upload finishes.

## 12. Success criteria (hackathon)

- Demo steps 1–9 work live on a real low-end phone, twice in a row.
- An evaluation doc with real numbers and named failure cases.
- No claim in any material that our evaluation can't back up.

## 13. Decisions log

| #   | Question                                    | Decision                                                                                                                                                       |
| --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Selected team?                              | Yes                                                                                                                                                            |
| 2   | Photo or video?                             | Both                                                                                                                                                           |
| 3   | Precise GPS for analysts?                   | Yes, vetted analysts and legal only, every view logged                                                                                                         |
| 4   | CSO review?                                 | Pursue at kickoff: The ICIR via organisers/mentors, Yiaga Africa directly                                                                                      |
| 5   | INEC clauses per incident type              | Task (backend): download INEC's 2026 Conduct of Elections guidelines into `docs/sources/` and map the taxonomy; cite it as "published by INEC", not "gazetted" |
| 6   | Escrow custodian names                      | Generic in product (A/B/C), recommended holders in the runbook                                                                                                 |
| 7   | Native Android app?                         | No. PWA only                                                                                                                                                   |
| 8   | AI during the build                         | Mock by default; real Claude only for the evaluation and demo                                                                                                  |
| 9   | Witness independence                        | Hybrid: distinct pseudonyms required (strict), device-key collusion flag, soft signals shown; no distance rule                                                 |
| 10  | One pseudonym per observer per ward per day | Accepted; same-day linkability is the trade-off                                                                                                                |
| 11  | Stack                                       | Next.js (frontend + API, one deploy), Postgres + PostGIS in Docker, Drizzle, Zod, Postgres jobs table, Python worker                                           |

## 14. Open questions

1. **[DECIDE]** Opus 5.5 or Haiku 5.5 for the real classifier run?
2. **[VERIFY]** Are Azure credits actually given to selected teams? How much, when, and do they cover Marketplace services (Claude on Foundry)? Ask at kickoff. Nothing in the plan depends on them.
3. **[VERIFY]** Does SBPN exist with usable weights?
4. **[VERIFY]** Current text of Evidence Act s.84, with a lawyer.
