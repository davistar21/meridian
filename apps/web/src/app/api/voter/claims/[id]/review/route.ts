import { Id, ReviewVoterClaimRequest, VoterClaim } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { reviewClaim } from "@/server/voter/service";

/** POST /api/voter/claims/:id/review - vetted analyst only. Voters see the result. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["vetted_analyst"]);
  const input = await parseBody(req, ReviewVoterClaimRequest);
  return VoterClaim.parse(await reviewClaim(db, Id.parse(params.id), session.userId, input));
});
