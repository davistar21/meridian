import { Id, IncidentDetail } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { getIncident } from "@/server/incidents/service";

/** GET /api/incidents/:id - precision follows the caller's role (F3 privacy rule). */
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const id = Id.parse(params.id);
  return IncidentDetail.parse(await getIncident(db, id, session));
});
