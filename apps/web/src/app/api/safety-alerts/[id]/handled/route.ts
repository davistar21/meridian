import { HandleSafetyAlertResponse, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { handleSafetyAlert } from "@/server/safety/service";

/** POST /api/safety-alerts/:id/handled - someone is dealing with it; take it off the list. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["vetted_analyst", "admin"]);
  await handleSafetyAlert(db, Id.parse(params.id), session.userId);
  return HandleSafetyAlertResponse.parse({ ok: true });
});
