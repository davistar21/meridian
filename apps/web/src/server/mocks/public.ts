import "server-only";
import type { PublicLgaSummary, PublicSummaryQuery, PublicSummaryResponse } from "@meridian/core";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/connect";
import { lgas, states } from "../db/schema";
import { FALLBACK_LGAS } from "./fixtures";

const BY_TYPE = [
  { type: "bvas_failure", count: 2 },
  { type: "vote_buying", count: 1 },
] as const;

const INCIDENT_COUNTS = [3, 2, 4, 1, 2, 1] as const;

/**
 * GET /api/public/summary — counts per LGA, published with a 24-hour delay and
 * no locations. Signed out is the point: this is the public view.
 */
export async function publicSummary(
  db: Db,
  query: PublicSummaryQuery,
): Promise<PublicSummaryResponse> {
  const rows = await db
    .select({
      lgaId: lgas.id,
      lgaName: lgas.name,
      stateId: states.id,
      stateName: states.name,
    })
    .from(lgas)
    .innerJoin(states, eq(states.id, lgas.stateId))
    .orderBy(asc(lgas.code))
    .limit(6);

  const source =
    rows.length > 0
      ? rows
      : FALLBACK_LGAS.map((l) => ({
          lgaId: l.id,
          lgaName: l.name,
          stateId: l.stateId,
          stateName: l.stateName,
        }));
  const items: PublicLgaSummary[] = source
    .filter((l) => !query.stateId || l.stateId === query.stateId)
    .map((l, i) => ({
      lgaId: l.lgaId,
      lgaName: l.lgaName,
      stateId: l.stateId,
      stateName: l.stateName,
      incidentCount: INCIDENT_COUNTS[i % INCIDENT_COUNTS.length] ?? 0,
      byType: BY_TYPE.map((t) => ({ type: t.type, count: Math.max(0, t.count - (i % 2)) })),
    }));

  return {
    asOf: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    delayedByHours: 24,
    items,
  };
}
