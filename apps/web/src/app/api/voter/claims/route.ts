import { ListVoterClaimsResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { listClaims } from "@/server/voter/service";

/** GET /api/voter/claims - the review queue, most asked first. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["vetted_analyst", "admin"]);
  return ListVoterClaimsResponse.parse({ items: await listClaims(db) });
});
