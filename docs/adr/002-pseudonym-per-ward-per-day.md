# ADR-002: One blind-signed pseudonym per observer, per ward, per election day

- Status: accepted (28 Nov 2026)
- Deciders: whole team

## Context

We must count independent witnesses honestly (one person must not become "three witnesses") without the server ever learning which observer sent a report. On a PWA, device keys are free to regenerate, so they can't establish identity, and per-report anonymous tokens can't be linked at all, so they can't count people.

## Decision

- At accreditation the CSO issues each observer **one enrolment code per ward per election day**; the database enforces uniqueness on (observer escrow, ward, date).
- The phone generates a random pseudonym, blinds it, and redeems the code for an **RSA blind signature** (RFC 9474) from that ward and date's issuer key. The server never sees the unblinded pseudonym.
- Every upload and report carries the pseudonym and its signature.
- **Witnesses in an incident = distinct valid pseudonyms**; "multi-witness" needs ≥ 3.
- **Collusion flag:** if one device key appears under several pseudonyms in an incident, they count as one and the analyst is warned.
- No minimum-distance rule: genuine witnesses at the same polling unit stand metres apart.

## Consequences

- An observer's reports from one ward on one day are linkable to each other, never to their identity, and never across wards or days. Accepted: observers usually stay at one polling unit.
- Several real observers who agree to lie can still corroborate a false report. Cryptography can't stop that; analysts judge, and the evaluation says so.
- We depend on a maintained blind-RSA library; Noah records the choice in a follow-up ADR.
