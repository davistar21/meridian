import { ListPollingUnitsQuery, ListPollingUnitsResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listPollingUnits } from "@/server/geo/service";
import { parseQuery, route } from "@/server/http/route";

/** GET /api/geo/polling-units?wardId= */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, STAFF);
  const { wardId } = parseQuery(req, ListPollingUnitsQuery);
  return ListPollingUnitsResponse.parse({ items: await listPollingUnits(db, wardId) });
});
