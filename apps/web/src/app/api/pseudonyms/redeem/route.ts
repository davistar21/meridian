import { RedeemPseudonymRequest, RedeemPseudonymResponse } from "@meridian/core";
import { parseBody, route } from "@/server/http/route";
import { getDb } from "@/server/db/client";
import { redeemPseudonym } from "@/server/trust/service";

/**
 * POST /api/pseudonyms/redeem - no session: the observer's phone.
 * Never log the body: the code, blinded message and signature stay out of logs.
 */
export const POST = route(async ({ req }) => {
  const input = await parseBody(req, RedeemPseudonymRequest);
  const result = await redeemPseudonym(getDb(), input);
  return RedeemPseudonymResponse.parse(result);
});
