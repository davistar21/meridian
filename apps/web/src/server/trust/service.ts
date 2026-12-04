import "server-only";
import {
  CUSTODIAN_MODULUS_BITS,
  type CustodianKey,
  type Custodian,
  b64urlDecode,
  b64urlEncode,
  blindSign,
  generateIssuerKey,
  sha256Hex,
  toArrayBuffer,
  utf8,
} from "@meridian/core";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { custodianKeys, enrolmentCodes, escrowRecords, issuerKeys, wards } from "../db/schema";
import { ApiError, conflict, notFound } from "../http/errors";
import { openPrivateKey, sealPrivateKey, vaultKey } from "./key-vault";

// ---------------------------------------------------------------------------
// Custodian keys
// ---------------------------------------------------------------------------

/** The current key for each custodian (up to three). */
export async function listCustodianKeys(db: Db): Promise<CustodianKey[]> {
  const rows = await db
    .select()
    .from(custodianKeys)
    .where(isNull(custodianKeys.retiredAt))
    .orderBy(custodianKeys.custodian);
  return rows.map((r) => ({
    custodian: r.custodian as Custodian,
    custodianKeyId: r.id,
    publicKeySpki: r.publicKeySpki,
  }));
}

/** Register a custodian's new public key and retire their previous one. */
export async function registerCustodianKey(
  db: Db,
  input: { custodian: Custodian; publicKeySpki: string },
): Promise<CustodianKey> {
  await assertCustodianPublicKey(input.publicKeySpki);
  const id = `ck_${crypto.randomUUID()}`;
  await db.transaction(async (tx) => {
    await tx
      .update(custodianKeys)
      .set({ retiredAt: new Date() })
      .where(and(eq(custodianKeys.custodian, input.custodian), isNull(custodianKeys.retiredAt)));
    await tx.insert(custodianKeys).values({ id, ...input });
  });
  return { custodian: input.custodian, custodianKeyId: id, publicKeySpki: input.publicKeySpki };
}

/** Must be an RSA-OAEP SHA-256 public key at least as strong as the escrow scheme expects. */
async function assertCustodianPublicKey(spki: string): Promise<void> {
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(b64urlDecode(spki)),
      { name: "RSA-OAEP", hash: "SHA-256" },
      true,
      ["encrypt"],
    );
  } catch {
    throw new ApiError("bad_request", "publicKeySpki is not an RSA public key");
  }
  const { modulusLength } = key.algorithm as RsaHashedKeyAlgorithm;
  if (modulusLength < CUSTODIAN_MODULUS_BITS) {
    throw new ApiError(
      "bad_request",
      `Custodian keys must be at least ${CUSTODIAN_MODULUS_BITS}-bit`,
    );
  }
}

// ---------------------------------------------------------------------------
// Observers (identity escrow)
// ---------------------------------------------------------------------------

export interface EscrowInput {
  schemeVersion: 1;
  ciphertext: string;
  iv: string;
  shares: { custodian: Custodian; custodianKeyId: string; encryptedShare: string }[];
}

/**
 * Store a sealed identity sealed in the officer's browser. The server can't
 * open it; it only checks the three shares are sealed to the current A, B and
 * C keys, so the record can actually be unsealed later.
 */
export async function registerObserver(db: Db, escrow: EscrowInput): Promise<{ escrowId: string }> {
  const current = new Map(
    (await listCustodianKeys(db)).map((k) => [k.custodian, k.custodianKeyId]),
  );
  const custodians = escrow.shares.map((s) => s.custodian).sort();
  const sealedToCurrentKeys =
    custodians.join() === "A,B,C" &&
    escrow.shares.every((s) => current.get(s.custodian) === s.custodianKeyId);
  if (!sealedToCurrentKeys) {
    throw new ApiError(
      "bad_request",
      "Escrow must be sealed to the current keys of custodians A, B and C",
    );
  }
  const [row] = await db
    .insert(escrowRecords)
    .values({
      schemeVersion: escrow.schemeVersion,
      ciphertext: escrow.ciphertext,
      iv: escrow.iv,
      shares: escrow.shares,
    })
    .returning({ id: escrowRecords.id });
  if (!row) throw new Error("escrow insert failed");
  return { escrowId: row.id };
}

// ---------------------------------------------------------------------------
// Issuer keys (one pseudonym-signing key per ward per election date)
// ---------------------------------------------------------------------------

export type TrustTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type IssuerKeyRow = typeof issuerKeys.$inferSelect;

/** Return the ward's key for that date, creating it on first use. Safe under concurrent officers. */
export async function getOrCreateIssuerKey(
  db: Db,
  wardId: string,
  electionDate: string,
): Promise<IssuerKeyRow> {
  const existing = await findIssuerKey(db, wardId, electionDate);
  if (existing) return existing;

  const id = `ik_${crypto.randomUUID()}`;
  const pair = await generateIssuerKey();
  const sealed = await sealPrivateKey(vaultKey(), id, pair.privateKeyPkcs8);
  pair.privateKeyPkcs8.fill(0);
  await db
    .insert(issuerKeys)
    .values({
      id,
      wardId,
      electionDate,
      publicKeySpki: b64urlEncode(pair.publicKeySpki),
      privateKeyCiphertext: sealed.ciphertext,
      privateKeyIv: sealed.iv,
    })
    .onConflictDoNothing({ target: [issuerKeys.wardId, issuerKeys.electionDate] });
  // If another officer won the race, theirs is the one.
  const created = await findIssuerKey(db, wardId, electionDate);
  if (!created) throw new Error("issuer key insert failed");
  return created;
}

async function findIssuerKey(db: Db | TrustTx, wardId: string, electionDate: string) {
  const [row] = await db
    .select()
    .from(issuerKeys)
    .where(and(eq(issuerKeys.wardId, wardId), eq(issuerKeys.electionDate, electionDate)));
  return row;
}

// ---------------------------------------------------------------------------
// Enrolment codes
// ---------------------------------------------------------------------------

export const ENROLMENT_CODE_TTL_MS = 15 * 60 * 1000;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 12 Crockford base32 characters (60 bits) as XXXX-XXXX-XXXX. */
export function newEnrolmentCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => CROCKFORD[b & 31]).join(""); // 256 % 32 == 0: no bias
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

/** Forgiving of case, dashes, spaces and look-alike letters (O→0, I/L→1). */
export function normaliseEnrolmentCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function hashEnrolmentCode(code: string): Promise<string> {
  return sha256Hex(utf8(normaliseEnrolmentCode(code)));
}

/**
 * Deploy an observer to one ward on one election day. One pseudonym per
 * observer per ward per day: an unredeemed code is replaced (the old one stops
 * working); once redeemed, no further code is issued (409).
 */
export async function createEnrolmentCode(
  db: Db,
  input: { escrowId: string; wardId: string; electionDate: string },
): Promise<{ code: string; expiresAt: string; issuerKeyId: string }> {
  const [escrow] = await db
    .select({ id: escrowRecords.id })
    .from(escrowRecords)
    .where(eq(escrowRecords.id, input.escrowId));
  if (!escrow) throw notFound("Observer");
  const [ward] = await db.select({ id: wards.id }).from(wards).where(eq(wards.id, input.wardId));
  if (!ward) throw notFound("Ward");

  const issuerKey = await getOrCreateIssuerKey(db, input.wardId, input.electionDate);

  const code = newEnrolmentCode();
  const codeHash = await hashEnrolmentCode(code);
  const expiresAt = new Date(Date.now() + ENROLMENT_CODE_TTL_MS);
  const issued = await db
    .insert(enrolmentCodes)
    .values({ ...input, codeHash, expiresAt })
    .onConflictDoUpdate({
      target: [enrolmentCodes.escrowId, enrolmentCodes.wardId, enrolmentCodes.electionDate],
      set: { codeHash, expiresAt, createdAt: new Date() },
      setWhere: isNull(enrolmentCodes.redeemedAt),
    })
    .returning({ id: enrolmentCodes.id });
  if (issued.length === 0) {
    throw conflict("This observer already has a pseudonym for this ward and date");
  }
  return { code, expiresAt: expiresAt.toISOString(), issuerKeyId: issuerKey.id };
}

// ---------------------------------------------------------------------------
// Pseudonyms (blind signing)
// ---------------------------------------------------------------------------

const ISSUER_MODULUS_BYTES = 256; // 2048-bit issuer keys
const INVALID_CODE = "This code is invalid, already used or expired";

/**
 * The observer's phone swaps an enrolment code for a blind signature on its
 * pseudonym. The server never sees the pseudonym. One transaction: if signing
 * fails, the code is not used up.
 *
 * Never log the code, the blinded message or the signature.
 */
export async function redeemPseudonym(
  db: Db,
  input: { code: string; blindedMessage: string },
): Promise<{ blindSignature: string; issuerKeyId: string; wardId: string; electionDate: string }> {
  const blinded = b64urlDecode(input.blindedMessage);
  if (blinded.length !== ISSUER_MODULUS_BYTES) {
    throw new ApiError("bad_request", `blindedMessage must be ${ISSUER_MODULUS_BYTES} bytes`);
  }
  const codeHash = await hashEnrolmentCode(input.code);

  return db.transaction(async (tx) => {
    const [code] = await tx
      .update(enrolmentCodes)
      .set({ redeemedAt: new Date() })
      .where(
        and(
          eq(enrolmentCodes.codeHash, codeHash),
          isNull(enrolmentCodes.redeemedAt),
          gt(enrolmentCodes.expiresAt, new Date()),
        ),
      )
      .returning({ wardId: enrolmentCodes.wardId, electionDate: enrolmentCodes.electionDate });
    // Same answer for unknown, used and expired codes: a guesser learns nothing.
    if (!code) throw new ApiError("forbidden", INVALID_CODE);

    const key = await findIssuerKey(tx, code.wardId, code.electionDate);
    if (!key) throw new Error("issuer key missing for an issued code");

    const privateKey = await openPrivateKey(vaultKey(), key.id, {
      ciphertext: key.privateKeyCiphertext,
      iv: key.privateKeyIv,
    });
    let signature: Uint8Array;
    try {
      signature = await blindSign(privateKey, blinded);
    } catch {
      throw new ApiError("bad_request", "blindedMessage could not be signed");
    } finally {
      privateKey.fill(0);
    }
    return {
      blindSignature: b64urlEncode(signature),
      issuerKeyId: key.id,
      wardId: code.wardId,
      electionDate: code.electionDate,
    };
  });
}

/** Public half of an issuer key, for phones and the offline verifier. */
export async function getIssuerKey(
  db: Db,
  issuerKeyId: string,
): Promise<{ issuerKeyId: string; wardId: string; electionDate: string; publicKeySpki: string }> {
  const [row] = await db
    .select({
      issuerKeyId: issuerKeys.id,
      wardId: issuerKeys.wardId,
      electionDate: issuerKeys.electionDate,
      publicKeySpki: issuerKeys.publicKeySpki,
    })
    .from(issuerKeys)
    .where(eq(issuerKeys.id, issuerKeyId));
  if (!row) throw notFound("Issuer key");
  return row;
}
