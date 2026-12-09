import { EvidencePack, Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getPack } from "@/server/evidence/service";
import { route } from "@/server/http/route";
import { getBlobStore } from "@/server/storage/blob";

/** GET /api/evidence-packs/:id - status, and a 30-minute download link once ready (logged). */
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["legal"]);
  const pack = await getPack(db, getBlobStore(), Id.parse(params.id), session.userId);
  return Response.json(EvidencePack.parse(pack));
});
