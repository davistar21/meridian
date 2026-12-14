import { EnrolmentRequestStatusRequest, EnrolmentRequestStatusResponse, Id } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { requestStatus } from "@/server/trust/sessions";

/**
 * POST /api/enrolment-requests/:id/status - no session: the phone that made
 * the request, proven by its token. Never log the body or the returned code.
 */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const { token } = await parseBody(req, EnrolmentRequestStatusRequest);
  return EnrolmentRequestStatusResponse.parse(
    await requestStatus(getDb(), Id.parse(params.id), token),
  );
});
