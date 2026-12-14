import { z } from "zod";
import { Custodian } from "../enums";
import { Base64Url, ElectionDate, Id, IsoDateTime } from "../primitives";

/**
 * POST /api/observers   (role: accreditation_officer)
 *
 * The officer's browser encrypts the observer's identity BEFORE sending:
 * a fresh AES-256-GCM data key encrypts the identity JSON, the data key is
 * Shamir-split 2-of-3, and each share is encrypted to that custodian's public key.
 * The server only ever stores ciphertext; it cannot unmask anyone on its own.
 */
export const RegisterObserverRequest = z.object({
  escrow: z.object({
    schemeVersion: z.literal(1),
    ciphertext: Base64Url,
    iv: Base64Url,
    shares: z
      .array(
        z.object({ custodian: Custodian, custodianKeyId: z.string(), encryptedShare: Base64Url }),
      )
      .length(3),
  }),
});
export const RegisterObserverResponse = z.object({ escrowId: Id });

/**
 * POST /api/enrolment-codes   (role: accreditation_officer)
 *
 * Deploys an observer to one ward on one election day. The server refuses a
 * second code for the same observer + ward + date: that cap is what makes
 * witness counting honest.
 */
export const CreateEnrolmentCodeRequest = z.object({
  escrowId: Id,
  wardId: Id,
  electionDate: ElectionDate,
});
export const CreateEnrolmentCodeResponse = z.object({
  code: z.string(), // short, single-use; shown as QR to the observer
  expiresAt: IsoDateTime,
  /**
   * The ward's issuer key. Put it in the QR with the code: the phone must fetch
   * this public key and blind its pseudonym with it BEFORE redeeming.
   */
  issuerKeyId: z.string(),
});

/**
 * POST /api/pseudonyms/redeem   (no session: the observer's phone)
 *
 * The phone generates a random 32-byte pseudonym, blinds it (RFC 9474 RSA blind
 * signatures) and sends only the blinded message with the code. The server
 * signs blind, so it never learns which pseudonym it signed.
 */
export const RedeemPseudonymRequest = z.object({
  code: z.string(),
  blindedMessage: Base64Url,
});
export const RedeemPseudonymResponse = z.object({
  blindSignature: Base64Url,
  issuerKeyId: z.string(), // one RSA key per ward per election date
  wardId: Id,
  electionDate: ElectionDate,
});

/** GET /api/issuer-keys/:issuerKeyId  (public) - lets phones and the verifier check signatures. */
export const IssuerKeyResponse = z.object({
  issuerKeyId: z.string(),
  wardId: Id,
  electionDate: ElectionDate,
  publicKeySpki: Base64Url,
});

/** What the phone attaches to every upload and report after unblinding. */
export const PseudonymCredential = z.object({
  pseudonym: Base64Url,
  signature: Base64Url,
  issuerKeyId: z.string(),
  wardId: Id,
  electionDate: ElectionDate,
});
export type PseudonymCredential = z.infer<typeof PseudonymCredential>;

/**
 * Custodian (escrow keyholder) public keys. Each custodian makes an RSA-OAEP
 * SHA-256 key pair (3072-bit) offline and keeps the private half; an admin
 * uploads only the public half. Registering a new key for a custodian retires
 * their old one. The officer's browser fetches the current three to seal identities.
 *
 * POST /api/custodian-keys   (role: admin)
 * GET  /api/custodian-keys   (roles: accreditation_officer, admin)
 */
export const CustodianKey = z.object({
  custodian: Custodian,
  custodianKeyId: z.string(),
  publicKeySpki: Base64Url,
});
export type CustodianKey = z.infer<typeof CustodianKey>;

export const RegisterCustodianKeyRequest = z.object({
  custodian: Custodian,
  publicKeySpki: Base64Url,
});
export const RegisterCustodianKeyResponse = CustodianKey;
export const ListCustodianKeysResponse = z.object({ items: z.array(CustodianKey) });

/** A sealed identity, as the officer's browser or the observer's phone sends it. */
export const SealedEscrow = RegisterObserverRequest.shape.escrow;

/**
 * POST /api/observers/batch   (role: accreditation_officer)
 *
 * Roster import: up to 200 sealed identities at once, in the order sent. The
 * response lists escrow IDs in the same order (ADR-004).
 */
export const RegisterObserversBatchRequest = z.object({
  escrows: z.array(SealedEscrow).min(1).max(200),
});
export const RegisterObserversBatchResponse = z.object({ escrowIds: z.array(Id) });

// ---------------------------------------------------------------------------
// Group enrolment sessions (ADR-004)
// ---------------------------------------------------------------------------

export const ENROLMENT_SESSION_MAX_CAP = 500;

/** POST /api/enrolment-sessions   (role: accreditation_officer) */
export const CreateEnrolmentSessionRequest = z.object({
  wardId: Id,
  electionDate: ElectionDate,
  cap: z.number().int().min(1).max(ENROLMENT_SESSION_MAX_CAP),
  minutes: z.number().int().min(15).max(480),
});

export const EnrolmentRequestStatus = z.enum(["pending", "approved", "rejected", "delivered"]);
export type EnrolmentRequestStatus = z.infer<typeof EnrolmentRequestStatus>;

export const EnrolmentSessionSummary = z.object({
  id: Id,
  /** Short handle observers type if the camera fails, with the current code. */
  handle: z.string(),
  wardId: Id,
  wardName: z.string(),
  electionDate: ElectionDate,
  cap: z.number().int(),
  opensAt: IsoDateTime,
  closesAt: IsoDateTime,
  closedAt: IsoDateTime.nullable(),
  /** Pending plus approved (and enrolled): the places used against the cap. */
  used: z.number().int(),
  pending: z.number().int(),
  enrolled: z.number().int(),
});
export type EnrolmentSessionSummary = z.infer<typeof EnrolmentSessionSummary>;

export const ListEnrolmentSessionsResponse = z.object({
  items: z.array(EnrolmentSessionSummary),
});

export const EnrolmentRequestView = z.object({
  id: Id,
  matchCode: z.string(),
  status: EnrolmentRequestStatus,
  createdAt: IsoDateTime,
  decidedAt: IsoDateTime.nullable(),
});
export type EnrolmentRequestView = z.infer<typeof EnrolmentRequestView>;

/** GET /api/enrolment-sessions/:id   (role: accreditation_officer) */
export const EnrolmentSessionDetail = EnrolmentSessionSummary.extend({
  /** The code on screen now; null once the session is closed or out of its window. */
  code: z.string().nullable(),
  /** Seconds until the code changes. */
  secondsLeft: z.number().int(),
  requests: z.array(EnrolmentRequestView),
});
export type EnrolmentSessionDetail = z.infer<typeof EnrolmentSessionDetail>;

/** POST /api/enrolment-requests/:id/decision   (role: accreditation_officer) */
export const DecideEnrolmentRequest = z.object({ approve: z.boolean() });

/**
 * POST /api/enrolment-sessions/join   (no session: the observer's phone)
 * The rotating code proves the phone was in the room in the last two minutes.
 */
export const JoinEnrolmentSessionRequest = z.object({
  handle: z.string().min(4).max(16),
  code: z.string().min(4).max(16),
});
export const JoinEnrolmentSessionResponse = z.object({
  /** Lets the phone send its request in the next 15 minutes. */
  joinPass: z.string(),
  wardName: z.string(),
  electionDate: ElectionDate,
  custodianKeys: z.array(CustodianKey).length(3),
});

/** POST /api/enrolment-requests   (no session: the observer's phone) */
export const CreateEnrolmentRequestRequest = z.object({
  joinPass: z.string(),
  escrow: SealedEscrow,
});
export const CreateEnrolmentRequestResponse = z.object({
  requestId: Id,
  /** Shown large on the phone; the officer matches it in the queue. */
  matchCode: z.string(),
  /** Secret: proves this phone made the request. Only its hash is stored. */
  token: z.string(),
});

/** POST /api/enrolment-requests/:id/status   (no session: the observer's phone) */
export const EnrolmentRequestStatusRequest = z.object({ token: z.string() });
export const EnrolmentRequestStatusResponse = z.object({
  status: EnrolmentRequestStatus,
  /** Only once, when an approved request is first collected. */
  ticket: z.object({ code: z.string(), issuerKeyId: z.string() }).nullable(),
});
