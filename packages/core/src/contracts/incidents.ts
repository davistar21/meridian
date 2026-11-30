import { z } from "zod";
import { CaptureType, IncidentStatus, IncidentType, ReportStatus, Verdict } from "../enums";
import { Id, IsoDateTime, LatLng, PageQuery, page } from "../primitives";

/**
 * Location at the caller's precision. vetted_analyst and legal get "exact"
 * (and the view is written to the custody log); everyone else gets "ward".
 */
export const LocationView = z.discriminatedUnion("precision", [
  z.object({ precision: z.literal("exact"), wardId: Id, point: LatLng, accuracyM: z.number() }),
  z.object({ precision: z.literal("ward"), wardId: Id, centroid: LatLng }),
]);
export type LocationView = z.infer<typeof LocationView>;

export const LivenessResult = z.object({
  verdict: Verdict,
  signals: z.array(
    z.object({
      name: z.enum(["motion_consistency", "screen_artefacts", "context", "known_media"]),
      verdict: Verdict,
      score: z.number().min(0).max(1).nullable(),
      detail: z.string(),
    }),
  ),
});
export type LivenessResult = z.infer<typeof LivenessResult>;

export const ClassifierResult = z.object({
  provider: z.enum(["mock", "claude"]),
  type: IncidentType,
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});
export type ClassifierResult = z.infer<typeof ClassifierResult>;

export const ReportSummary = z.object({
  id: Id,
  status: ReportStatus,
  captureType: CaptureType,
  capturedAt: IsoDateTime,
  location: LocationView.nullable(),
  observerType: IncidentType.nullable(),
  liveness: LivenessResult.nullable(),
  classifier: ClassifierResult.nullable(),
  duress: z.boolean(),
  /** Short-lived URL; only for roles allowed to view media. */
  mediaUrl: z.url().nullable(),
});
export type ReportSummary = z.infer<typeof ReportSummary>;

export const IncidentSummary = z.object({
  id: Id,
  status: IncidentStatus,
  type: IncidentType, // analyst-confirmed type if set, else best suggestion
  typeConfirmed: z.boolean(),
  wardId: Id,
  location: LocationView,
  /** Distinct valid pseudonyms. "multiWitness" when >= 3. */
  witnessCount: z.number().int().min(0),
  multiWitness: z.boolean(),
  /** One device key seen under 2+ pseudonyms in this incident. */
  collusionFlag: z.boolean(),
  reportCount: z.number().int().min(1),
  firstReportAt: IsoDateTime,
  lastReportAt: IsoDateTime,
});
export type IncidentSummary = z.infer<typeof IncidentSummary>;

/** GET /api/incidents   (roles: volunteer and up) */
export const ListIncidentsQuery = PageQuery.extend({
  status: IncidentStatus.optional(),
  type: IncidentType.optional(),
  lgaId: Id.optional(),
  wardId: Id.optional(),
  since: IsoDateTime.optional(),
});
export type ListIncidentsQuery = z.infer<typeof ListIncidentsQuery>;
export const ListIncidentsResponse = page(IncidentSummary);
export type ListIncidentsResponse = z.infer<typeof ListIncidentsResponse>;

export const ReviewAction = z.enum(["confirm", "correct", "escalate", "dismiss"]);

export const IncidentReview = z.object({
  at: IsoDateTime,
  byUserId: Id,
  action: ReviewAction,
  type: IncidentType.nullable(),
  comment: z.string().nullable(),
});
export type IncidentReview = z.infer<typeof IncidentReview>;

/** GET /api/incidents/:id */
export const IncidentDetail = IncidentSummary.extend({
  reports: z.array(ReportSummary),
  reviews: z.array(IncidentReview),
});
export type IncidentDetail = z.infer<typeof IncidentDetail>;

/** POST /api/incidents/:id/reviews   (roles: vetted_analyst, legal) */
export const ReviewIncidentRequest = z
  .object({
    action: ReviewAction,
    type: IncidentType.optional(), // required when action == "correct"
    comment: z.string().max(2000).optional(),
  })
  .refine((r) => r.action !== "correct" || r.type !== undefined, {
    message: "type is required when action is correct",
    path: ["type"],
  });
export type ReviewIncidentRequest = z.infer<typeof ReviewIncidentRequest>;

/** POST /api/incidents/:id/reviews response: the new review and the updated incident. */
export const ReviewIncidentResponse = z.object({
  review: IncidentReview,
  incident: IncidentDetail,
});
export type ReviewIncidentResponse = z.infer<typeof ReviewIncidentResponse>;
