import { Id, IncidentBrief } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { draftBrief } from "@/server/brief/agent";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";

/** POST /api/incidents/:id/brief - an AI-drafted triage brief; read-only, not stored. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["vetted_analyst", "legal"]);
  const brief = await draftBrief(db, session, Id.parse(params.id));
  return Response.json(IncidentBrief.parse(brief));
});
