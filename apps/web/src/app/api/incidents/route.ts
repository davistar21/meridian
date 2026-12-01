import { ListIncidentsQuery, ListIncidentsResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseQuery, route } from "@/server/http/route";
import { listMockIncidents } from "@/server/mocks/incidents";
import { mockJson } from "@/server/mocks/response";

/** GET /api/incidents - fixture data until the incidents tables land (x-meridian-mock: 1). */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const query = parseQuery(req, ListIncidentsQuery);
  return mockJson(ListIncidentsResponse.parse(await listMockIncidents(db, query, session.role)));
});
