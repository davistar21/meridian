# Meridian PRD

| | |
|---|---|
| Status | **Draft v0.1 for team iteration** (24 Nov 2026) |
| Team | You (lead), Noah, Demilade: three full-stack developers |
| Event | #AI4Elections Hackathon. Tracks 5 (Observation & Citizen Accountability) and 4 (Cybersecurity & Resilience) |
| Build sprint | 28 Nov – 13 Dec 2026 (16 days) |
| Demo Day / Finale | 15–16 Dec 2026, Lagos |
| Background | `../../meridian-application.md`, `../../ai4elections-opportunity-research-2026-11-24.md` |

Comments in this doc are marked **[DECIDE]** where the team needs to make a call, and **[VERIFY]** where a fact needs checking before we rely on it.

---

## 1. Problem

Election observers, party agents and NYSC ad-hoc staff witness incidents such as ballot snatching, prefilled result sheets, BVAS failures and collation disruptions. Two things go wrong:

1. **Their evidence is weak.** Videos arrive with no provenance, recycled clips from 2019 or 2023 flood situation rooms, and tribunals reject electronic evidence that lacks a proper Section 84 Evidence Act foundation.
2. **They are exposed.** Tools that tie reports to a name and phone number, like IReV-Sentinel's public observer registry, put the reporter at physical risk.

Meridian addresses both at once: **evidence that can be trusted, from a reporter who cannot be identified**, with an AI-assisted situation room that turns a flood of reports into corroborated incidents.

## 2. Goals and non-goals

### Goals (hackathon)

- G1. Capture an incident live on a low-end Android phone, offline if necessary, with a tamper-evident hash chain and a device signature.
- G2. Prove a report came from an observer accredited for that ward, without the server ever learning which observer.
- G3. Flag likely recycled or screen-filmed footage, and say how confident we are.
- G4. Triage and cluster reports in a situation-room dashboard, with a human confirming every AI suggestion.
- G5. Export an evidence package: media, hash chain, verification report and a **draft** Section 84 certificate for the CSO's responsible officer to sign.
- G6. Ship the required deliverables: working prototype, methodology doc, evaluation with honest limitations, privacy/security note and a 2-minute video.

### Non-goals

- No integration with live INEC systems (IReV, BVAS). The rules forbid it.
- No result tallying or EC8A OCR. That is another product.
- No native iOS or Android app during the sprint. PWA only (see §8 for what this costs us).
- No public, precise incident map. We will not publish locations precise enough to identify an observer.
- No claim that our output is "admissible". Only a court decides that. We claim *built to support a Section 84 foundation*.

## 3. Users

| Persona | Need | Surface |
|---|---|---|
| **Field observer** (CSO volunteer, NYSC corps member, journalist) | Report fast, stay anonymous, work with no signal, hide the app if searched | Capture PWA |
| **CSO accreditation officer** | Enrol vetted observers once and issue credentials per ward | Admin console |
| **Situation-room analyst** | See what is happening, which incidents are corroborated and what needs escalation | Triage dashboard |
| **CSO legal officer** | Produce an evidence pack for an ERC review or a tribunal, and sign the certificate | Export flow |
| **Escrow custodians** (CSO plus an independent legal custodian) | Unseal an identity only when a court orders it | Unseal ceremony (CLI) |
| **Judge or verifier** (third party) | Check that a pack hasn't been altered | Offline verifier (web page / CLI) |

## 4. Core user flows

### F1. Accreditation (before election day)
1. The CSO officer verifies the observer in person or via NIN + OTP. **This happens outside Meridian during the demo; we only record the outcome.**
2. The identity record is encrypted with a fresh data key. That key is split 2-of-3 (Shamir) between the CSO, an independent legal custodian and a cold-storage share. The server stores only ciphertext plus an opaque `escrow_id`.
3. The observer's phone generates a non-extractable signing key (WebCrypto ECDSA P-256), then requests a **batch of one-time blind tokens** scoped to their ward (RSA blind signatures, RFC 9474, using a per-ward issuer key).
4. The CSO signs the tokens blind. It knows *who* got tokens, but cannot later link any token to a report.

### F2. Capture (election day)
1. The observer opens the PWA. Capture uses only the live camera via `getUserMedia`. There is no file picker anywhere in the app.
2. MediaRecorder emits a chunk every 2 seconds. Each chunk is hashed and chained: `h_i = SHA256(h_{i-1} ‖ SHA256(chunk_i) ‖ sensor_digest_i)`.
3. Sensor telemetry (GPS, accelerometer/gyroscope at about 60 Hz, monotonic clock) is recorded alongside.
4. On stop, the device signs the final chain head plus a manifest. The observer picks an incident type (optional; the AI suggests one) and adds an optional voice or text note.
5. The package is encrypted and stored in IndexedDB, then uploaded when connectivity returns (Background Sync, with manual retry). Each upload spends one blind token.
6. **Duress mode:** a second PIN opens a decoy screen (for example a calculator). Pending uploads keep running in the background.

### F3. Triage (situation room)
1. Ingest verifies the token, device signature and hash chain. Failures are rejected with a reason.
2. Workers run the liveness/spoof analysis and the AI classification and attach a suggested type, a confidence and a rationale.
3. Reports within the same ward or **2 km and 20 min** cluster into an incident. When there are ≥3 independent reports (distinct tokens and device keys), the incident is marked "multi-witness". **[DECIDE]** whether distinct device keys are enough for "independent".
4. An analyst confirms or corrects the type and escalates. Nothing is auto-published.

### F4. Evidence export
1. The legal officer selects an incident and generates a pack: original media, chain and manifest, a verification report, sensor summary, the AI output (labelled as decision support), the custody log of who accessed it and when, and a draft Section 84 certificate.
2. The officer signs the certificate. The pack hash is recorded in an append-only log.
3. Anyone can verify a pack offline with the standalone verifier.

### F5. Unseal (court order only)
A ceremony needs 2 of 3 custodians to combine shares and decrypt one identity record. It is logged and cannot be done from the web UI. Demo uses synthetic identities.

## 5. Requirements

Priority: **P0** must ship for the demo, **P1** should ship, **P2** stretch.

### Capture PWA
| ID | Requirement | P |
|---|---|---|
| C1 | Live camera capture only, video and photo; no gallery or file input path | P0 |
| C2 | 2s chunk hash chain + sensor digest; signed manifest with a non-extractable key | P0 |
| C3 | Offline queue (IndexedDB), encrypted at rest, resumable upload | P0 |
| C4 | Blind-token enrolment and per-report token spend | P0 |
| C5 | Runs on a 2GB RAM Android Chrome phone without dropped frames at 480p | P0 |
| C6 | Duress PIN and decoy screen | P1 |
| C7 | Report languages: English and Pidgin UI; Hausa, Yorùbá, Igbo UI strings | P1 |
| C8 | SMS fallback: structured incident code with an HMAC, no media | P2 |

### Backend and trust
| ID | Requirement | P |
|---|---|---|
| B1 | Ingest verifies token, signature and chain; rejects with a reason | P0 |
| B2 | Per-ward issuer keys; blind issuance endpoint for CSO officers only | P0 |
| B3 | Identity escrow: encrypted records, 2-of-3 Shamir split, unseal CLI | P0 |
| B4 | No IP addresses or user agents stored with reports; strip them at the edge | P0 |
| B5 | Append-only custody log (hash-linked) for every access and export | P0 |
| B6 | Role-based access: observer, analyst, legal, admin | P0 |
| B7 | Evidence pack export + standalone offline verifier | P0 |

### Situation room
| ID | Requirement | P |
|---|---|---|
| S1 | Incident list and map at **ward-level** precision for analysts by default | P0 |
| S2 | Spatio-temporal clustering and multi-witness flag | P0 |
| S3 | AI incident classification with confidence and rationale; analyst confirm/correct | P0 |
| S4 | Liveness/spoof result shown per report: pass, flag or inconclusive, with the signals behind it | P0 |
| S5 | Draft Section 84 certificate generation | P0 |
| S6 | Public aggregate view (counts per LGA, delayed) | P2 |

## 6. AI and detection

The rules require honest accuracy claims. Every model output is **decision support** with a three-state result: *pass / flag / inconclusive*.

### 6.1 Incident classification
- **Input:** the observer's note (text or a transcribed voice note), keyframes (about 1 per 2s) and the audio transcript.
- **Model:** a multimodal LLM on Azure OpenAI (sponsor credits), with a fixed taxonomy and structured output. **[VERIFY]** which Azure models and quotas the credits cover.
- **Transcription:** Whisper-class ASR for English and Pidgin. The research names "SBPN" for Nigerian languages. **[VERIFY]** that the model exists with usable weights before we plan around it.
- **Taxonomy (v0):** late opening, BVAS failure / no replacement, over-voting, ballot snatching or destruction, violence or intimidation, vote buying, prefilled result sheet, collation disruption, declaration under duress, other. **[VERIFY]** these against the INEC 2026 Regulations and Guidelines with clause references.

### 6.2 Liveness and recycled-media signals
Each signal is weak on its own, so we combine them and publish how well each one does.
1. **Motion consistency:** correlate optical flow (frame-to-frame camera motion) with gyroscope rotation. A hand-held real scene correlates. A filmed screen shows camera motion but scene content that doesn't match it, and replayed footage has its own motion. *Best signal, most work.*
2. **Screen artefacts:** FFT peaks from Moiré patterns, refresh-rate banding, screen-bezel and rectangle detection.
3. **Context sanity:** GPS present and plausible for the token's ward, timestamps within the election window, no time jumps between chunks.
4. **Known-media match:** perceptual hashes compared against a seed set of known viral clips. This is P1.

**What we will not claim:** "100% detection". A virtual-camera app on a rooted phone can bypass any browser-based capture. We state that limit plainly in the evaluation.

### 6.3 Evaluation plan (feeds the required evaluation doc)
- **Liveness set:** about 60 real-scene clips and about 60 screen-replay clips, across at least 5 phones, indoor and outdoor. Report precision and recall per signal and combined, plus the inconclusive rate.
- **Classification set:** about 100 scripted, labelled synthetic reports. Report per-class accuracy and a confusion matrix.
- **Device performance:** dropped frames, CPU use and upload time on the lowest-end phone we can get.
- **Targets to aim for, not to claim:** liveness recall ≥85% at ≤10% false flags; triage accuracy ≥80% on the top 5 classes. **[DECIDE]**

## 7. Privacy and security

### Threat model (summary)
| Threat | Mitigation |
|---|---|
| Thug or official identifies the reporter from the report | Blind tokens; no PII on the server; IP stripping; ward-level map precision; publication delay |
| Reporter identified from *location* (only one observer at that PU) | Precise coordinates are visible only to the legal role; analysts see ward level; nothing precise is public |
| Reports linked to each other, then to a person | One-time tokens per report. **[DECIDE]** Device key per report too? (That costs us device-level corroboration.) |
| CSO insider unmasks an observer | 2-of-3 escrow; an independent custodian is required; every unseal is logged |
| Phone seized | Encrypted queue, duress PIN, auto-purge after upload |
| Fake reports or flooding | Ward-scoped tokens with a capped batch size; signature and chain checks |
| Recycled or screen-filmed media | §6.2 signals, quarantine on flag |
| Evidence altered after upload | Hash chain, signed manifest, append-only custody log, offline verifier |

### Honest limits we will state
- WebCrypto keys are **non-extractable but not hardware-attested**. Browsers can't prove they run on a genuine, unrooted phone, and true hardware attestation (Play Integrity / Key Attestation) needs a native app. The research's "hardware-attested" wording should become **"device-bound"** in everything we submit.
- Blind tokens hide *which* observer sent a report, not the fact that the person is an accredited observer for that ward.

### NDPA 2023
The CSO is the data controller, and we act as processor. Before any real deployment, the CSO needs a lawful basis (consent, plus a public-interest argument), a DPIA (this is high-risk processing), data minimisation and a retention schedule. **The demo uses synthetic identities only.**

### Section 84 Evidence Act
Section 84(4) contemplates a certificate signed by a person in a responsible position in relation to the device or process. So Meridian generates a **draft** certificate with a technical annex, and a named CSO officer signs it. **[VERIFY]** the current text of s.84 (including the Evidence (Amendment) Act 2023) and recent appellate practice with a lawyer before Demo Day. A one-hour call with an election-petition lawyer is worth a lot to the judges.

## 8. Proposed architecture

```
 Capture PWA (React + Vite, service worker, IndexedDB, WebCrypto)
        │  encrypted package + blind token + signed manifest
        ▼
 Edge (strip IP/UA) ──► API (TypeScript, Fastify) ──► Postgres + PostGIS
                              │                         (reports, incidents,
                              ▼                          custody log, escrow ciphertext)
                         Job queue ──► Analysis worker (Python: OpenCV flow/FFT,
                              │                         ASR, LLM triage)
                              ▼
                        Object storage (encrypted media)
 Situation-room dashboard (React)   Admin console   Offline verifier (static page + CLI)
```

| Choice | Proposal | Why / alternative |
|---|---|---|
| Language | TypeScript everywhere except the analysis worker | All three of you are full-stack; Python only where OpenCV and ML need it |
| Repo | pnpm monorepo: `apps/capture`, `apps/dashboard`, `apps/api`, `workers/analysis`, `packages/crypto`, `tools/verifier` | Shared crypto code between client, server and verifier |
| Blind signatures | RFC 9474 RSA blind signatures (e.g. Cloudflare's `blindrsa-ts`) **[VERIFY]** maintenance status | Privacy Pass is the alternative; more moving parts |
| Secret sharing | Shamir library, audited if possible | – |
| Queue | Postgres-backed (pg-boss) | No extra infrastructure |
| Hosting | Azure (credits): App Service or Container Apps, Azure Postgres, Blob Storage | **[DECIDE]** Run Postgres in a container to save time? |
| Maps | MapLibre + public ward boundaries **[VERIFY]** source (GRID3 / INEC PU list) | – |

**[DECIDE]** We could skip `apps/dashboard` as a separate app and make it a route group inside one React app with role gating. Fewer deploys, but a bigger bundle on the observer's phone.

## 9. Team split (proposal)

| Owner | Area |
|---|---|
| **You** | Capture PWA: camera and chunking, hash chain, offline queue, duress mode, device testing |
| **Noah** | Trust backend: blind-token issuance, ingest verification, escrow and unseal CLI, custody log, evidence pack and verifier |
| **Demilade** | Intelligence and situation room: analysis worker (liveness signals, ASR, LLM triage), clustering, dashboard |

Shared: `packages/crypto` (owned by Noah, reviewed by you), the evaluation dataset (everyone films clips), the video and docs (final 3 days).

## 10. Timeline

| Dates | Milestone |
|---|---|
| **24–27 Nov (pre-sprint)** | Spikes, each answering one question: (a) MediaRecorder 2s chunks + hashing on the cheapest phone; (b) blind RSA round trip in browser and Node; (c) optical-flow vs gyro correlation on 10 clips; (d) Azure credits and model access. Repo scaffold + CI. |
| 28 Nov – 2 Dec | **Walking skeleton:** capture → upload → verify → list in dashboard, end to end with dummy tokens |
| 3 – 7 Dec | Real blind tokens + escrow; offline queue; liveness signals v1; LLM triage v1; clustering |
| 8 – 10 Dec | Evidence pack + verifier + draft certificate; duress mode; record evaluation set and run the numbers |
| 11 – 13 Dec | **Feature freeze 11 Dec.** Bug fixes, docs (methodology, evaluation, privacy/security), 2-minute video, demo rehearsal ×3 |
| 15–16 Dec | Demo Day / Finale |

## 11. Demo script (2-minute video and live)

1. A judge scans a QR code and receives an anonymous ward credential (synthetic enrolment).
2. Film a staged "prefilled result sheet" scene. Show that no gallery option exists.
3. Turn on airplane mode mid-capture; the report queues. Turn it off and it uploads.
4. Film a laptop playing an old clip. The report is flagged as a likely screen replay, and the signals are shown.
5. Two more teammates report nearby, and the incident becomes "multi-witness".
6. The analyst confirms the AI type and exports a pack, and the legal role signs the draft certificate.
7. Edit one byte of the exported video. The offline verifier fails and shows which chunk was altered.
8. Show the database: no names, no phone numbers, no IPs.

## 12. Success criteria for the hackathon

- Steps 1–8 of the demo work live, on a real low-end phone, twice in a row.
- Evaluation doc with real numbers and named failure cases.
- No claim in any material that we can't back up with our evaluation.

## 13. Open questions

1. **[DECIDE]** Are we confirmed as a selected team, and what does kickoff on 28 Nov require from us?
2. **[DECIDE]** Photo capture in v1, or video only?
3. **[DECIDE]** Should analysts see precise GPS for multi-witness incidents?
4. **[VERIFY]** Can we get a CSO (The ICIR is a partner) to review the workflow, even in a 30-minute call? A named pilot partner is a big differentiator.
5. **[VERIFY]** Which INEC 2026 Guideline clauses map to each incident type?
6. **[DECIDE]** Keep the name of the escrow roles generic, or name a real custodian type (e.g. NBA-nominated lawyer)?
