import "server-only";
import {
  CUSTODIAN_MODULUS_BITS,
  type CustodianKey,
  type Custodian,
  b64urlDecode,
  toArrayBuffer,
} from "@meridian/core";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { custodianKeys, escrowRecords } from "../db/schema";
import { ApiError } from "../http/errors";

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
