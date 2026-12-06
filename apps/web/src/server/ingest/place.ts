import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { pollingUnits } from "../db/schema";

export interface KnownPlace {
  wardId: string;
  kind: "polling_unit";
}

/**
 * Which ward is this place in? Polling units only, for now (decided 6 Dec 2026).
 *
 * COLLATION CENTRES: not in the database yet (Demilade, P1). When a
 * collation-centres table lands, look it up here too and widen `kind`.
 * Until then, a report about a collation centre is rejected as unknown_place.
 * Open team question: LGA and state centres serve many wards, but pseudonyms
 * are per ward, so "place must be in the pseudonym's ward" needs a rule for them.
 */
export async function findPlace(db: Db, placeId: string): Promise<KnownPlace | null> {
  const [unit] = await db
    .select({ wardId: pollingUnits.wardId })
    .from(pollingUnits)
    .where(eq(pollingUnits.id, placeId));
  return unit ? { wardId: unit.wardId, kind: "polling_unit" } : null;
}
