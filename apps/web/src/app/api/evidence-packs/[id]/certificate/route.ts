import { Id, SignCertificateRequest } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { signCertificate } from "@/server/evidence/service";
import { parseBody, route } from "@/server/http/route";

/** POST /api/evidence-packs/:id/certificate - the officer attests the draft. Once only. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["legal"]);
  const input = await parseBody(req, SignCertificateRequest);
  await signCertificate(db, Id.parse(params.id), session.userId, input);
  return new Response(null, { status: 204 });
});
