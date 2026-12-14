import { Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { sendTest } from "@/server/integrations/webhooks";

/** POST /api/webhooks/:id/test - admin only: queue a ping. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  return Response.json({ deliveryId: await sendTest(db, Id.parse(params.id)) }, { status: 202 });
});
