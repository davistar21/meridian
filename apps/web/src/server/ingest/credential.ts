import "server-only";
import { type PseudonymCredential, b64urlDecode, sha256Hex, verifyPseudonym } from "@meridian/core";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { issuerKeys } from "../db/schema";
import { env } from "../env";
import { type ElectionWindow, type WindowSettings, electionWindow, isWithin } from "./window";

export type CredentialRejection =
  | "invalid_pseudonym" // malformed, or the blind signature doesn't verify
  | "unknown_issuer_key"
  | "credential_mismatch" // ward or date differ from the issuer key's
  | "outside_election_window"; // submitted before the window or after the late deadline

export type CredentialCheck =
  | { ok: true; pseudonymHash: string; issuerKeyId: string; window: ElectionWindow }
  | { ok: false; reason: CredentialRejection; pseudonymHash: string | null };

export function windowSettings(): WindowSettings {
  const e = env();
  return {
    opens: e.ELECTION_WINDOW_OPENS,
    closes: e.ELECTION_WINDOW_CLOSES,
    closesDaysAfter: e.ELECTION_WINDOW_CLOSES_DAYS_AFTER,
    lateSubmissionDays: e.LATE_SUBMISSION_DAYS,
  };
}

/**
 * Is this a genuine, in-date pseudonym for the ward it claims?
 * Never logs or returns the pseudonym; callers get only its hash.
 */
export async function checkCredential(
  db: Db,
  credential: PseudonymCredential,
  now: Date = new Date(),
  settings: WindowSettings = windowSettings(),
): Promise<CredentialCheck> {
  let pseudonym: Uint8Array;
  let signature: Uint8Array;
  try {
    pseudonym = b64urlDecode(credential.pseudonym);
    signature = b64urlDecode(credential.signature);
  } catch {
    return { ok: false, reason: "invalid_pseudonym", pseudonymHash: null };
  }
  const pseudonymHash = await sha256Hex(pseudonym);
  const reject = (reason: CredentialRejection): CredentialCheck => ({
    ok: false,
    reason,
    pseudonymHash,
  });

  const [key] = await db.select().from(issuerKeys).where(eq(issuerKeys.id, credential.issuerKeyId));
  if (!key) return reject("unknown_issuer_key");
  if (key.wardId !== credential.wardId || key.electionDate !== credential.electionDate) {
    return reject("credential_mismatch");
  }
  if (!(await verifyPseudonym(b64urlDecode(key.publicKeySpki), pseudonym, signature))) {
    return reject("invalid_pseudonym");
  }
  const window = electionWindow(key.electionDate, settings);
  if (!isWithin(now, window.start, window.submitUntil)) return reject("outside_election_window");

  return { ok: true, pseudonymHash, issuerKeyId: key.id, window };
}
