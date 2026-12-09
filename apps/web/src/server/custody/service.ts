import "server-only";
import { canonicalJson, sha256Hex, utf8 } from "@meridian/core";
import { asc, desc, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { custodyLog } from "../db/schema";

export type CustodyTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type CustodyAction =
  | "view_incident_location"
  | "view_incident_media"
  | "create_user"
  | "update_user"
  | "pack_built"
  | "pack_downloaded"
  | "pack_certified"
  | "unseal";

/** IDs and flags only: never locations, pseudonyms, media keys or anything that identifies an observer. */
export type CustodySubject = Record<string, string | boolean>;

export interface CustodyEvent {
  /** Null for actions with no staff member, e.g. a CLI ceremony. */
  actorUserId: string | null;
  action: CustodyAction;
  subject: CustodySubject;
}

/** prev_hash of the very first row. */
export const GENESIS_HASH = "0".repeat(64);

/** One fixed advisory-lock key so appends are serialised and the chain never forks. */
const CUSTODY_LOCK_KEY = 0x6375_7374_6f64; // "custod"

/** Append one entry to the custody log in its own transaction. */
export async function recordAccess(db: Db, event: CustodyEvent): Promise<void> {
  await db.transaction((tx) => recordAccessInTx(tx, event));
}

/** Append inside the caller's transaction, so the entry commits or rolls back with their work. */
export async function recordAccessInTx(tx: CustodyTx, event: CustodyEvent): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${CUSTODY_LOCK_KEY})`);
  const [last] = await tx
    .select({ hash: custodyLog.hash })
    .from(custodyLog)
    .orderBy(desc(custodyLog.seq))
    .limit(1);
  const prevHash = last?.hash ?? GENESIS_HASH;
  const at = new Date();
  const hash = await entryHash(prevHash, { at: at.toISOString(), ...event });
  await tx.insert(custodyLog).values({ at, ...event, prevHash, hash });
}

/** hash = SHA256(prevHash || JCS(entry)), as lowercase hex. */
export async function entryHash(
  prevHash: string,
  entry: { at: string } & CustodyEvent,
): Promise<string> {
  const { at, actorUserId, action, subject } = entry;
  return sha256Hex(utf8(prevHash + canonicalJson({ at, actorUserId, action, subject })));
}

export type CustodyVerification =
  | { ok: true; entries: number; head: string }
  | { ok: false; failedSeq: number; reason: "broken_link" | "hash_mismatch" };

/**
 * Walk the whole log in order and recompute every hash. Reports the first row
 * whose link to the previous row, or whose own content, doesn't match.
 */
export async function verifyCustodyLog(db: Db | CustodyTx): Promise<CustodyVerification> {
  const rows = await db.select().from(custodyLog).orderBy(asc(custodyLog.seq));
  let prev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prevHash !== prev) return { ok: false, failedSeq: row.seq, reason: "broken_link" };
    const expected = await entryHash(prev, {
      at: row.at.toISOString(),
      actorUserId: row.actorUserId,
      action: row.action as CustodyAction,
      subject: row.subject as CustodySubject,
    });
    if (row.hash !== expected) return { ok: false, failedSeq: row.seq, reason: "hash_mismatch" };
    prev = row.hash;
  }
  return { ok: true, entries: rows.length, head: prev };
}
