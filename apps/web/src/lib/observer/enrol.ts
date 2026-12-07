import {
  b64urlDecode,
  b64urlEncode,
  blind,
  finalize,
  generatePseudonym,
  verifyPseudonym,
  type PseudonymCredential,
} from "@meridian/core";
import { api } from "@/lib/api/endpoints";

/**
 * What the officer's QR code holds: the single-use code and the ward's issuer
 * key, which the phone needs BEFORE redeeming (it blinds with that key).
 *   meridian-enrol:v1:<code>:<issuerKeyId>
 * Typed by hand it's the same two values separated by a space.
 */
export const ENROL_PREFIX = "meridian-enrol:v1:";

export interface EnrolmentTicket {
  code: string;
  issuerKeyId: string;
}

export function enrolmentPayload(ticket: EnrolmentTicket) {
  return `${ENROL_PREFIX}${ticket.code}:${ticket.issuerKeyId}`;
}

export function parseEnrolment(text: string): EnrolmentTicket | null {
  const raw = text.trim();
  const parts = raw.startsWith(ENROL_PREFIX)
    ? raw.slice(ENROL_PREFIX.length).split(":")
    : raw.split(/\s+/);
  if (parts.length !== 2) return null;
  const [code, issuerKeyId] = parts as [string, string];
  if (!/^[0-9A-Za-z-]{8,20}$/.test(code) || !/^[0-9A-Za-z_-]{6,80}$/.test(issuerKeyId)) {
    return null;
  }
  return { code, issuerKeyId };
}

export class EnrolmentError extends Error {
  constructor(readonly reason: "issuer_mismatch" | "bad_signature") {
    super(reason);
    this.name = "EnrolmentError";
  }
}

/**
 * Get a pseudonym credential the server can't link to this observer:
 * make a random pseudonym, blind it with the ward's issuer key, have the
 * server sign it blind, unblind, and check the signature before keeping it.
 */
export async function enrol(ticket: EnrolmentTicket): Promise<PseudonymCredential> {
  const issuer = (await api.pseudonyms.issuerKey(ticket.issuerKeyId)).data;
  const spki = b64urlDecode(issuer.publicKeySpki);

  const pseudonym = generatePseudonym();
  const { blindedMessage, inv } = await blind(pseudonym, spki);
  const redeemed = (
    await api.pseudonyms.redeem({ code: ticket.code, blindedMessage: b64urlEncode(blindedMessage) })
  ).data;
  if (redeemed.issuerKeyId !== ticket.issuerKeyId || redeemed.wardId !== issuer.wardId) {
    throw new EnrolmentError("issuer_mismatch");
  }

  const signature = await finalize(pseudonym, spki, b64urlDecode(redeemed.blindSignature), inv);
  if (!(await verifyPseudonym(spki, pseudonym, signature))) {
    throw new EnrolmentError("bad_signature");
  }
  return {
    pseudonym: b64urlEncode(pseudonym),
    signature: b64urlEncode(signature),
    issuerKeyId: redeemed.issuerKeyId,
    wardId: redeemed.wardId,
    electionDate: redeemed.electionDate,
  };
}
