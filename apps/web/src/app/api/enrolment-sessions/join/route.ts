import { JoinEnrolmentSessionRequest, JoinEnrolmentSessionResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { joinSession } from "@/server/trust/sessions";

/**
 * POST /api/enrolment-sessions/join - no session: the observer's phone.
 * Never log the body: the code is a short-lived secret.
 */
export const POST = route(async ({ req }) => {
  const input = await parseBody(req, JoinEnrolmentSessionRequest);
  return JoinEnrolmentSessionResponse.parse(await joinSession(getDb(), input));
});
