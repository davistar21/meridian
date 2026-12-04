import { RegisterObserverRequest, RegisterObserverResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { registerObserver } from "@/server/trust/service";

/** POST /api/observers - store an identity sealed in the officer's browser. Never log the body. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  const { escrow } = await parseBody(req, RegisterObserverRequest);
  const result = await registerObserver(db, escrow);
  return Response.json(RegisterObserverResponse.parse(result), { status: 201 });
});
