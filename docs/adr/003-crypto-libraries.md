# ADR-003: Crypto libraries and parameters

- Status: proposed (4 Dec 2026)
- Deciders: Noah, Demilade (CODEOWNERS for `packages/core/src/crypto/`)

## Context

The crypto helpers in `packages/core/src/crypto` run in three places: the observer's phone (capture, pseudonym), the officer's browser (escrow), and the server and offline verifier. So they must use WebCrypto only, with no Node APIs. WebCrypto has no blind signatures and no secret sharing, so we need two libraries for those. ADR-002 left the blind-RSA library choice open.

## Decision

| Need                          | Choice                                                                                      | Why                                                                                                                                                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blind signatures (ADR-002)    | `@cloudflare/blindrsa-ts` 0.4.x, **RSABSSA-SHA384-PSS-Deterministic**, 2048-bit issuer keys | Implements RFC 9474 exactly, runs on WebCrypto in browsers and Node, Apache-2.0, maintained by Cloudflare (released Sept 2026). The deterministic variant is safe because the message is already 32 random bytes, and it keeps the credential to `{ pseudonym, signature }`. |
| 2-of-3 key splitting (escrow) | `shamir-secret-sharing` 0.0.4 (Privy)                                                       | Small, no dependencies, uses the platform's random source, independently audited (Cure53, Zellic).                                                                                                                                                                           |
| Everything else               | WebCrypto built-ins                                                                         | SHA-256; ECDSA P-256 device keys (non-extractable); AES-256-GCM for the identity; RSA-OAEP-SHA-256 (3072-bit) for custodian keys.                                                                                                                                            |

Signed data is canonicalised with RFC 8785 (JCS), implemented in-house (`jcs.ts`, tested against the RFC's examples) because it's small and needs no dependency.

## Consequences

- Both libraries are pinned in the lockfile and updated through Dependabot. A change to either needs both CODEOWNERS.
- `blindrsa-ts` bundles `sjcl` for big-number maths; it adds weight to the capture bundle, so load it only on the enrolment screen.
- Issuer keys are 2048-bit to keep the phone fast; they live for one election day only. Custodian keys are 3072-bit because they must protect identities for years.
- `shamir-secret-sharing` shares don't record which custodian they belong to; the escrow record does (`shares[].custodian`).
