import "server-only";
import type { RaiseSafetyAlertRequest, Role, SafetyAlert } from "@meridian/core";
import { desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { pollingUnits, reports, safetyAlerts, wards } from "../db/schema";
import { ApiError, notFound } from "../http/errors";
import { canSeePreciseLocation } from "../incidents/access";
import { checkCredential } from "../ingest/credential";

/**
 * Record that an observer typed the safety PIN. Never log the input.
 *
 * Unlike reports, this is accepted outside the election window: someone can be
 * forced to open the app the night before or a week after. The window is the
 * last thing checkCredential looks at, so the credential is already proven.
 */
export async function raiseSafetyAlert(
  db: Db,
  input: RaiseSafetyAlertRequest,
  now: Date = new Date(),
): Promise<void> {
  const cred = await checkCredential(db, input.credential, now);
  if (!cred.ok && cred.reason !== "outside_election_window") {
    throw new ApiError("verification_failed", cred.reason);
  }
  if (!cred.pseudonymHash) throw new ApiError("verification_failed", "invalid_pseudonym");

  const sent = new Date(input.openedAt);
  await db
    .insert(safetyAlerts)
    .values({
      pseudonymHash: cred.pseudonymHash,
      wardId: input.credential.wardId,
      openedAt: sent < now ? sent : now,
    })
    // A newer PIN entry opens the alert again; a re-sent copy changes nothing.
    .onConflictDoUpdate({
      target: safetyAlerts.pseudonymHash,
      set: { openedAt: sql`excluded.opened_at`, handledAt: null, handledBy: null },
      setWhere: sql`excluded.opened_at > ${safetyAlerts.openedAt}`,
    });
}

/** Alerts nobody has handled yet, newest first. */
export async function listSafetyAlerts(db: Db, role: Role): Promise<SafetyAlert[]> {
  const rows = await db
    .select({
      id: safetyAlerts.id,
      pseudonymHash: safetyAlerts.pseudonymHash,
      wardName: wards.name,
      openedAt: safetyAlerts.openedAt,
    })
    .from(safetyAlerts)
    .innerJoin(wards, eq(wards.id, safetyAlerts.wardId))
    .where(isNull(safetyAlerts.handledAt))
    .orderBy(desc(safetyAlerts.openedAt));

  return Promise.all(
    rows.map(async ({ pseudonymHash, openedAt, ...alert }) => ({
      ...alert,
      openedAt: openedAt.toISOString(),
      ...(canSeePreciseLocation(role) ? { lastPlaceName: await lastPlace(db, pseudonymHash) } : {}),
    })),
  );
}

async function lastPlace(db: Db, pseudonymHash: string): Promise<string | null> {
  const [row] = await db
    .select({ name: pollingUnits.name })
    .from(reports)
    .innerJoin(pollingUnits, eq(pollingUnits.id, reports.placeId))
    .where(eq(reports.pseudonymHash, pseudonymHash))
    .orderBy(desc(reports.capturedAt))
    .limit(1);
  return row?.name ?? null;
}

/** Take an alert off the list. Records who did it and when. */
export async function handleSafetyAlert(db: Db, id: string, userId: string): Promise<void> {
  const [row] = await db
    .update(safetyAlerts)
    .set({
      handledAt: sql`coalesce(${safetyAlerts.handledAt}, now())`,
      handledBy: sql`coalesce(${safetyAlerts.handledBy}, ${userId}::uuid)`,
    })
    .where(eq(safetyAlerts.id, id))
    .returning({ id: safetyAlerts.id });
  if (!row) throw notFound("Safety alert");
}
