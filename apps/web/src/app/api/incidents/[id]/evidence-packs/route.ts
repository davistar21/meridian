import { CreateEvidencePackResponse, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { requestPack } from "@/server/evidence/service";
import { assertIncidentVisible } from "@/server/incidents/service";
import { route } from "@/server/http/route";
import { getBlobStore } from "@/server/storage/blob";

/** POST /api/incidents/:id/evidence-packs - start building a pack; poll GET /api/evidence-packs/:id. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["legal"]);
  const incidentId = Id.parse(params.id);
  await assertIncidentVisible(db, incidentId, session);
  const { packId } = await requestPack(db, getBlobStore(), incidentId, session.userId);
  return Response.json(CreateEvidencePackResponse.parse({ packId }), { status: 202 });
});
