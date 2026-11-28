import { ListLgasQuery, ListLgasResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listLgas } from "@/server/geo/service";
import { parseQuery, route } from "@/server/http/route";

/** GET /api/geo/lgas?stateId= */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, STAFF);
  const { stateId } = parseQuery(req, ListLgasQuery);
  return ListLgasResponse.parse({ items: await listLgas(db, stateId) });
});
