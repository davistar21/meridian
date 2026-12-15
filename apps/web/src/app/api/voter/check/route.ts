import { CheckClaimResponse, VoterRequest } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { checkClaim } from "@/server/voter/service";

/** POST /api/voter/check - check a claim. Signed out; the claim joins the review queue. */
export const POST = route(async ({ req }) => {
  const { text, language } = await parseBody(req, VoterRequest);
  return CheckClaimResponse.parse(await checkClaim(getDb(), text, language));
});
