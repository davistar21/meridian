import { ListWardsQuery, ListWardsResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listWards } from "@/server/geo/service";
import { parseQuery, route } from "@/server/http/route";

/** GET /api/geo/wards?lgaId=  - thin route: auth, parse, call service, shape response. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, STAFF);
  const { lgaId } = parseQuery(req, ListWardsQuery);
  return ListWardsResponse.parse({ items: await listWards(db, lgaId) });
});
