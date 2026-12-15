import { Id, ListWebhookDeliveriesResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { listDeliveries } from "@/server/integrations/webhooks";

/** GET /api/webhooks/:id/deliveries - admin only: the 20 most recent. */
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  return ListWebhookDeliveriesResponse.parse(await listDeliveries(db, Id.parse(params.id)));
});
