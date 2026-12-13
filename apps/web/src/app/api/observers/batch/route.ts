import { RegisterObserversBatchRequest, RegisterObserversBatchResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { registerObserversBatch } from "@/server/trust/sessions";

/** POST /api/observers/batch - roster import: up to 200 sealed identities. Never log the body. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer"]);
  const { escrows } = await parseBody(req, RegisterObserversBatchRequest);
  const result = await registerObserversBatch(db, escrows);
  return Response.json(RegisterObserversBatchResponse.parse(result), { status: 201 });
});
