import { DecideEnrolmentRequest, EnrolmentRequestView, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { decideRequest } from "@/server/trust/sessions";

/** POST /api/enrolment-requests/:id/decision - approve or reject, after checking the person. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["accreditation_officer"]);
  const { approve } = await parseBody(req, DecideEnrolmentRequest);
  return EnrolmentRequestView.parse(
    await decideRequest(db, Id.parse(params.id), approve, session.userId),
  );
});
