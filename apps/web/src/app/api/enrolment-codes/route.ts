import { CreateEnrolmentCodeRequest, CreateEnrolmentCodeResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createEnrolmentCode } from "@/server/trust/service";

/** POST /api/enrolment-codes - one single-use code per observer, ward and election day. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  const input = await parseBody(req, CreateEnrolmentCodeRequest);
  const result = await createEnrolmentCode(db, input);
  return Response.json(CreateEnrolmentCodeResponse.parse(result), { status: 201 });
});
