import { ListIncidentsQuery, ListIncidentsResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseQuery, route } from "@/server/http/route";
import { listIncidents } from "@/server/incidents/service";

/** GET /api/incidents - filters, cursor pagination and per-role location precision. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const query = parseQuery(req, ListIncidentsQuery);
  return ListIncidentsResponse.parse(await listIncidents(db, query, session));
});
