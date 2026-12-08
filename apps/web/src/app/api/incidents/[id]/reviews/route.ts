import {
  Id,
  ReviewIncidentRequest,
  ReviewIncidentResponse,
  SubmitReviewRequest,
  SubmitReviewResponse,
} from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { reviewIncident, submitReview } from "@/server/incidents/service";
import { z } from "zod";

/** Either body: v0.4 (has `outcome`) or the older confirm/correct/escalate/dismiss. */
const Body = z.union([SubmitReviewRequest, ReviewIncidentRequest]);

/** POST /api/incidents/:id/reviews - credible?, type kept or corrected, one outcome. */
export const POST = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["vetted_analyst", "legal"]);
  const id = Id.parse(params.id);
  const input = await parseBody(req, Body);
  if ("outcome" in input) {
    const result = await submitReview(db, id, input, session);
    return Response.json(SubmitReviewResponse.parse(result), { status: 201 });
  }
  const result = await reviewIncident(db, id, input, session);
  return Response.json(ReviewIncidentResponse.parse(result), { status: 201 });
});
