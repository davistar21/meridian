# ADR-004: Enrolment at scale (group sessions, roster import, several wards)

- Status: accepted (13 Dec 2026)
- Deciders: David (Noah and Demilade not consulted: deadline)

## Context

The desk enrols one observer at a time: the officer types their details, picks a ward and shows a 15-minute, single-use QR code. Large observer groups deploy thousands of people, mostly trained in groups, and many cover more than one ward. Officers asked three things:

1. Enrol a room of observers without typing each one in.
2. Register a list the organisation already holds.
3. Deploy one observer to several wards.

ADR-002 still holds: **one pseudonym per observer, per ward, per election day**, signed blind, so the server never links a report to a person.

## Decision

### 1. Group enrolment sessions (rotating code, approval queue)

- An officer opens a **session** for one ward and one election day, with a **cap** (1–500 people) and a **time window** (15 minutes to 8 hours). They can close it early.
- The officer's screen shows a QR code that **changes every 60 seconds**: an HMAC of the session's secret and the current minute. The previous minute's code is also accepted, so a scan near the change still works. A photo of the screen sent to someone elsewhere goes stale within two minutes.
- The observer's phone **joins** with that code and receives the three custodian public keys and a **join pass** valid for 15 minutes. The pass is an HMAC, not stored, and gives them time to type.
- The observer types their **own** name, phone and organisation. The phone seals them for the custodians, exactly as the desk does, and sends only the sealed record. The server registers the escrow and creates a **pending request** with a random **4-digit match number**, shown large on the phone.
- The officer sees the queue, which shows match numbers only, never names. They check the person in front of them (their ID against what the phone shows, and the match number), then **approve** or **reject**. Only an approved request gets a single-use enrolment code for that escrow, ward and day. The phone fetches it with a secret request token and redeems it blind, as before.
- The cap counts pending and approved requests. Rejected requests free a place.
- Wrong codes are throttled per session (30 a minute), never per IP: we don't collect observers' network identifiers.

What this doesn't stop: one person enrolling twice under two invented identities in the same room. The approval step is the control. The officer approves people they can see and whose IDs they've checked. The cap and window limit the damage, and the evaluation says so.

### 2. Roster import (names never leave the officer's computer)

- The officer opens the organisation's CSV (`full_name` and `phone` columns, `organisation` optional; other columns are kept as they are). The browser seals every row for the custodians and registers the sealed records in batches of up to 200, in one transaction per batch.
- The browser then offers the **same file back with an `escrow_record` column**. The organisation already holds this file; Meridian never stores names, and the mapping from name to escrow record exists only in their copy.
- On deployment day, the desk opens that file **locally** (it isn't uploaded) so the officer can search for a person and issue their code without retyping anything. Rows that already have an escrow record are skipped on a second import.

### 3. Several wards per observer

- The deploy step can choose **several wards** for the same day. Each ward gets its own single-use code (the existing unique key on escrow, ward and date). One QR code carries all of them: up to 12 wards per deployment.
- The phone redeems each code for a **separate pseudonym**, one per ward as ADR-002 requires, and stores one credential per ward. When a report is filed, the phone uses the credential for the chosen place's ward. The server's check that the place is inside the credential's ward is unchanged.
- Witness counting is unchanged: an incident lives in one place, so only that ward's pseudonym can appear in it.

## Consequences

- Enrolment no longer needs the officer to type each identity, and a single officer can approve a queue in seconds per person.
- Two new tables: `enrolment_sessions`, which holds the HMAC secret and is closed after use, and `enrolment_requests`, which holds the match number, a hash of the request token and a status. Neither holds a name.
- The phone app stores several credentials. Older single-credential installs are read as a list of one.
- A phone that is closed while waiting for approval loses its place: the officer rejects the stale number and the observer joins again. Keeping the pending request on the phone is a follow-up.
- Multi-ward QR codes are larger; 12 wards stays well inside what a phone camera reads from a laptop screen.
