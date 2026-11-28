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

export const ClassifierResult = z.object({
  provider: z.enum(["mock", "claude"]),
  type: IncidentType,
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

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
export const ListIncidentsResponse = page(IncidentSummary);

/** GET /api/incidents/:id */
export const IncidentDetail = IncidentSummary.extend({
  reports: z.array(ReportSummary),
  reviews: z.array(
    z.object({
      at: IsoDateTime,
      byUserId: Id,
      action: z.enum(["confirm", "correct", "escalate", "dismiss"]),
      type: IncidentType.nullable(),
      comment: z.string().nullable(),
    }),
  ),
});

/** POST /api/incidents/:id/reviews   (roles: vetted_analyst, legal) */
export const ReviewIncidentRequest = z.object({
  action: z.enum(["confirm", "correct", "escalate", "dismiss"]),
  type: IncidentType.optional(), // required when action == "correct"
  comment: z.string().max(2000).optional(),
});
