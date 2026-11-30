import { Id, IncidentDetail } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { getMockIncident } from "@/server/mocks/incidents";
import { mockJson } from "@/server/mocks/response";

/** GET /api/incidents/:id - precision follows the caller's role (F3 privacy rule). */
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const id = Id.parse(params.id);
  return mockJson(IncidentDetail.parse(await getMockIncident(db, id, session.role)));
});
