import { z } from "zod";
import { IncidentType } from "../enums";
import { IsoDateTime, Id } from "../primitives";

/** Where a point in the brief comes from, so the analyst can check it on the page. */
export const BriefBasis = z.enum(["reports", "checks", "place_history", "ward_activity"]);
export type BriefBasis = z.infer<typeof BriefBasis>;

/** One thing the assistant looked up on its way to the brief. */
export const BriefStep = z.object({
  tool: z.string(),
  /** What it asked for, in words ("reports 1 and 2", "this place, last 7 days"). */
  asked: z.string(),
  /** What came back, in words. */
  found: z.string(),
});
export type BriefStep = z.infer<typeof BriefStep>;

/**
 * POST /api/incidents/:id/brief   (roles: vetted_analyst, legal)
 *
 * A triage brief drafted by an AI assistant that looks things up with
 * read-only tools. It informs the review; it never decides it, so there is
 * deliberately no outcome field. Not stored: each request drafts a new one.
 */
export const IncidentBrief = z.object({
  incidentId: Id,
  /** "mock" when no model is configured: a fixed practice brief, not AI. */
  provider: z.enum(["groq", "azure", "mock"]),
  model: z.string(),
  generatedAt: IsoDateTime,
  summary: z.string().min(1).max(800),
  typeAssessment: z.object({
    /** Does the evidence fit the incident's current type? */
    fitsType: z.boolean(),
    /** Only when it doesn't fit: the type the evidence points to. */
    suggestedType: IncidentType.nullable(),
    why: z.string().min(1).max(400),
  }),
  points: z
    .array(z.object({ text: z.string().min(1).max(300), basis: BriefBasis }))
    .min(1)
    .max(6),
  /** What a human should check before deciding. */
  openQuestions: z.array(z.string().min(1).max(200)).max(4),
  steps: z.array(BriefStep).max(12),
});
export type IncidentBrief = z.infer<typeof IncidentBrief>;
