import { CreateEnrolmentRequestRequest, CreateEnrolmentRequestResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createRequest } from "@/server/trust/sessions";

/**
 * POST /api/enrolment-requests - no session: the observer's phone asks to join
 * with its own sealed identity. Never log the body or the returned token.
 */
export const POST = route(async ({ req }) => {
  const input = await parseBody(req, CreateEnrolmentRequestRequest);
  const result = await createRequest(getDb(), input);
  return Response.json(CreateEnrolmentRequestResponse.parse(result), { status: 201 });
});
