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
