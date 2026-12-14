import {
  CreateEnrolmentSessionRequest,
  EnrolmentSessionSummary,
  ListEnrolmentSessionsResponse,
} from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createSession, listSessions } from "@/server/trust/sessions";

/** GET /api/enrolment-sessions - the 20 most recent group sessions. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  return ListEnrolmentSessionsResponse.parse({ items: await listSessions(db) });
});

/** POST /api/enrolment-sessions - open a group session for one ward and day (ADR-004). */
export const POST = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["accreditation_officer"]);
  const input = await parseBody(req, CreateEnrolmentSessionRequest);
  const created = await createSession(db, input, session.userId);
  return Response.json(EnrolmentSessionSummary.parse(created), { status: 201 });
});
