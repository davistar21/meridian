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
 * What the officer's QR code holds: single-use codes, each with its ward's
 * issuer key, which the phone needs BEFORE redeeming (it blinds with that key).
 *   meridian-enrol:v1:<code>:<issuerKeyId>                 one ward
 *   meridian-enrol:v2:<code>:<issuerKeyId>,<code>:<key>…   several wards (ADR-004)
 * Typed by hand it's the same values separated by spaces.
 *
 * A group session's screen instead shows
 *   meridian-join:v1:<handle>:<code>
 * where the code changes every minute; typed, it's the handle and the code.
 */
export const ENROL_PREFIX = "meridian-enrol:v1:";
export const ENROL_PREFIX_V2 = "meridian-enrol:v2:";
export const JOIN_PREFIX = "meridian-join:v1:";
export const MAX_WARDS = 12;

export interface EnrolmentTicket {
  code: string;
  issuerKeyId: string;
}

export type Scanned =
  | { kind: "tickets"; tickets: EnrolmentTicket[] }
  | { kind: "session"; handle: string; code: string };

export function enrolmentPayload(tickets: EnrolmentTicket | EnrolmentTicket[]) {
  const list = Array.isArray(tickets) ? tickets : [tickets];
  const pairs = list.map((t) => `${t.code}:${t.issuerKeyId}`);
  return pairs.length === 1 ? ENROL_PREFIX + pairs.join("") : ENROL_PREFIX_V2 + pairs.join(",");
}

/** What the officer types or reads out when the camera fails: code then key, per ward. */
export function typedTickets(tickets: EnrolmentTicket[]) {
  return tickets.map((t) => `${t.code} ${t.issuerKeyId}`).join(" ");
}

export function sessionPayload(handle: string, code: string) {
  return `${JOIN_PREFIX}${handle}:${code}`;
}

const isCode = (c: string) => /^[0-9A-Za-z-]{8,20}$/.test(c);
const isKey = (k: string) => /^[0-9A-Za-z_-]{6,80}$/.test(k);
const isHandle = (h: string) => /^[0-9A-Za-z]{8}$/.test(h);
const isSessionCode = (c: string) => /^[0-9A-Za-z]{3}-?[0-9A-Za-z]{3}$/.test(c);

function ticketsFrom(pairs: string[][]): Scanned | null {
  if (pairs.length === 0 || pairs.length > MAX_WARDS) return null;
  const tickets: EnrolmentTicket[] = [];
  for (const pair of pairs) {
    if (pair.length !== 2) return null;
    const [code, issuerKeyId] = pair as [string, string];
    if (!isCode(code) || !isKey(issuerKeyId)) return null;
    tickets.push({ code, issuerKeyId });
  }
  return { kind: "tickets", tickets };
}

/** Read a scanned QR code or typed text. Null if it isn't something Meridian made. */
export function parseScan(text: string): Scanned | null {
  const raw = text.trim();
  if (raw.startsWith(JOIN_PREFIX)) {
    const [handle, code, ...rest] = raw.slice(JOIN_PREFIX.length).split(":");
    if (rest.length || !handle || !code || !isHandle(handle) || !isSessionCode(code)) return null;
    return { kind: "session", handle, code };
  }
  if (raw.startsWith(ENROL_PREFIX)) return ticketsFrom([raw.slice(ENROL_PREFIX.length).split(":")]);
  if (raw.startsWith(ENROL_PREFIX_V2)) {
    return ticketsFrom(
      raw
        .slice(ENROL_PREFIX_V2.length)
        .split(",")
        .map((p) => p.split(":")),
    );
  }
  const words = raw.split(/\s+/);
  const [handle = "", code = ""] = words;
  if (words.length === 2 && isHandle(handle) && isSessionCode(code)) {
    return { kind: "session", handle, code };
  }
  if (words.length % 2 !== 0) return null;
  const pairs: string[][] = [];
  for (let i = 0; i < words.length; i += 2) pairs.push(words.slice(i, i + 2));
  return ticketsFrom(pairs);
}

/** One ward's ticket, as before multi-ward deployments. */
export function parseEnrolment(text: string): EnrolmentTicket | null {
  const scanned = parseScan(text);
  if (scanned?.kind !== "tickets" || scanned.tickets.length !== 1) return null;
  return scanned.tickets[0] ?? null;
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

/** Redeem each ward's code in turn: one unlinkable pseudonym per ward. */
export async function enrolAll(tickets: EnrolmentTicket[]): Promise<PseudonymCredential[]> {
  const credentials: PseudonymCredential[] = [];
  for (const ticket of tickets) credentials.push(await enrol(ticket));
  return credentials;
}
