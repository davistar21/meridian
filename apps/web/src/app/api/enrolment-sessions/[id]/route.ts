import { EnrolmentSessionDetail, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { getSession } from "@/server/trust/sessions";

/** GET /api/enrolment-sessions/:id - the code on screen now and the queue. */
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  return EnrolmentSessionDetail.parse(await getSession(db, Id.parse(params.id)));
});
