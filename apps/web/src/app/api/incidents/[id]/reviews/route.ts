import { Id, ReviewIncidentRequest, ReviewIncidentResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { reviewMockIncident } from "@/server/mocks/incidents";
import { mockJson } from "@/server/mocks/response";

/** POST /api/incidents/:id/reviews - analyst confirm/correct/escalate/dismiss. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["vetted_analyst", "legal"]);
  const id = Id.parse(params.id);
  const input = await parseBody(req, ReviewIncidentRequest);
  const result = await reviewMockIncident(db, id, input, session);
  return mockJson(ReviewIncidentResponse.parse(result), { status: 201 });
});
