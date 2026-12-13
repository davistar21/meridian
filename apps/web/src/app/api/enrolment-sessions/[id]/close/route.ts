import { EnrolmentSessionDetail, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { closeSession, getSession } from "@/server/trust/sessions";

/** POST /api/enrolment-sessions/:id/close - stop new joins now. Pending requests can still be decided. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  const id = Id.parse(params.id);
  await closeSession(db, id);
  return EnrolmentSessionDetail.parse(await getSession(db, id));
});
