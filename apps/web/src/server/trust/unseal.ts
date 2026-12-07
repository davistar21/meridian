import "server-only";
import {
  b64urlDecode,
  b64urlEncode,
  Custodian,
  decryptShare,
  generateCustodianKey,
  unsealIdentity,
  type SealedIdentity,
} from "@meridian/core";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { recordAccess } from "../custody/service";
import type { Db } from "../db/connect";
import { custodianKeys, escrowRecords } from "../db/schema";

/**
 * A keyholder's key file. A plain file, by decision: whoever holds it holds
 * that keyholder's share of the power, so it lives on their own USB stick,
 * never on a server. Unlocking still needs a second keyholder's file.
 */
export const CustodianKeyFile = z.object({
  meridianCustodianKey: z.literal(1),
  custodian: Custodian,
  publicKeySpki: z.string(),
  privateKeyPkcs8: z.string(),
  createdAt: z.string(),
});
export type CustodianKeyFile = z.infer<typeof CustodianKeyFile>;

/** Key ceremony: make a new key pair for one keyholder. */
export async function makeCustodianKeyFile(custodian: Custodian): Promise<CustodianKeyFile> {
  const pair = await generateCustodianKey();
  return {
    meridianCustodianKey: 1,
    custodian,
    publicKeySpki: b64urlEncode(pair.publicKeySpki),
    privateKeyPkcs8: b64urlEncode(pair.privateKeyPkcs8),
    createdAt: new Date().toISOString(),
  };
}

export function parseCustodianKeyFile(text: string): CustodianKeyFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new UnsealError("That file is not a Meridian keyholder key file.");
  }
  const parsed = CustodianKeyFile.safeParse(raw);
  if (!parsed.success) throw new UnsealError("That file is not a Meridian keyholder key file.");
  return parsed.data;
}

/** A problem the keyholders can act on; the message is safe to show them. */
export class UnsealError extends Error {
  override name = "UnsealError";
}

interface StoredShare {
  custodian: Custodian;
  custodianKeyId: string;
  encryptedShare: string;
}

/**
 * Open one sealed identity with two keyholders' key files. On success the
 * unseal is written to the custody log (escrow id and which keyholders took
 * part, never the identity) before the identity is returned.
 */
export async function unsealEscrow(
  db: Db,
  escrowId: string,
  keyFiles: readonly [CustodianKeyFile, CustodianKeyFile],
): Promise<Record<string, unknown>> {
  const [first, second] = keyFiles;
  if (first.custodian === second.custodian) {
    throw new UnsealError(
      `Both key files belong to keyholder ${first.custodian}; two different keyholders are needed.`,
    );
  }

  const [record] = await db.select().from(escrowRecords).where(eq(escrowRecords.id, escrowId));
  if (!record) throw new UnsealError("No sealed identity has that escrow id.");
  const shares = record.shares as StoredShare[];

  const keyIds = shares.map((s) => s.custodianKeyId);
  const registered = new Map(
    (
      await db
        .select({ id: custodianKeys.id, publicKeySpki: custodianKeys.publicKeySpki })
        .from(custodianKeys)
        .where(inArray(custodianKeys.id, keyIds))
    ).map((k) => [k.id, k.publicKeySpki]),
  );

  const opened: Uint8Array[] = [];
  for (const file of keyFiles) {
    const share = shares.find((s) => s.custodian === file.custodian);
    if (!share)
      throw new UnsealError(`This identity has no piece for keyholder ${file.custodian}.`);
    if (registered.get(share.custodianKeyId) !== file.publicKeySpki) {
      throw new UnsealError(
        `Keyholder ${file.custodian}'s key file is not the key this identity was locked with (perhaps an older or newer key).`,
      );
    }
    try {
      opened.push(await decryptShare(b64urlDecode(file.privateKeyPkcs8), share.encryptedShare));
    } catch {
      throw new UnsealError(`Keyholder ${file.custodian}'s key could not open their piece.`);
    }
  }

  let identity: Record<string, unknown>;
  try {
    identity = await unsealIdentity(
      {
        schemeVersion: record.schemeVersion as SealedIdentity["schemeVersion"],
        ciphertext: record.ciphertext,
        iv: record.iv,
      },
      opened,
    );
  } finally {
    for (const piece of opened) piece.fill(0);
  }

  await recordAccess(db, {
    actorUserId: null,
    action: "unseal",
    subject: { escrowId, custodians: [first.custodian, second.custodian].sort().join("+") },
  });
  return identity;
}
