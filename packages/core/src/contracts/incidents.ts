import { z } from "zod";
import {
  CaptureType,
  IncidentStatus,
  IncidentType,
  PlaceKind,
  ReportStatus,
  ReviewOutcome,
  Verdict,
} from "../enums";
import { Id, IsoDateTime, LatLng, PageQuery, Sha256Hex, page } from "../primitives";
import { Place } from "./geo";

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
  provider: z.enum(["mock", "claude", "azure", "groq"]),
  type: IncidentType,
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});
export type ClassifierResult = z.infer<typeof ClassifierResult>;

/**
 * PRD v0.4 §6.1: the classifier never sets a type. The API sends a hint only
 * when its suggestion differs from the observer's type, or the observer chose
 * "other"; otherwise `typeHint` is null. The review screen labels it
 * "decision support".
 */
export const TypeHint = z.object({
  provider: z.enum(["mock", "claude", "azure", "groq"]),
  suggestedType: IncidentType,
  confidence: z.number().min(0).max(1),
  reason: z.string().max(500),
});
export type TypeHint = z.infer<typeof TypeHint>;

/** A place as shown on an incident: enough to name it without another request. */
export const PlaceRef = Place.pick({ id: true, kind: true, code: true, name: true, wardId: true });
export type PlaceRef = z.infer<typeof PlaceRef>;

export const ReportSummary = z.object({
  id: Id,
  status: ReportStatus,
  captureType: CaptureType,
  capturedAt: IsoDateTime,
  location: LocationView.nullable(),
  observerType: IncidentType.nullable(),
  liveness: LivenessResult.nullable(),
  /** @deprecated v0.4: send `typeHint` instead. */
  classifier: ClassifierResult.nullable(),
  /** v0.4: null unless the classifier disagrees with the observer, or the type is "other". */
  typeHint: TypeHint.nullable().optional(),
  /**
   * v0.4: straight-line metres between the report's GPS fix and its place, or
   * null without a fix. Shown as a check ("GPS 3.1 km from PU 012"), never
   * used to regroup the report.
   */
  distanceFromPlaceM: z.number().nonnegative().nullable().optional(),
  duress: z.boolean(),
  /** Short-lived URL; only for roles allowed to view media. */
  mediaUrl: z.url().nullable(),
});
export type ReportSummary = z.infer<typeof ReportSummary>;

/**
 * Server-side handoff from ingest to incident clustering. This is not an HTTP
 * shape: Noah calls it after a report is verified/analysed, and the incidents
 * read model stores exactly these fields. `pseudonymHash` is SHA-256 of the
 * verified pseudonym, never the credential itself; no note, identity or raw
 * device key belongs here.
 */
export const IncidentReportSnapshot = z
  .object({
    reportId: Id,
    status: ReportStatus,
    captureType: CaptureType,
    capturedAt: IsoDateTime,
    wardId: Id,
    /**
     * v0.4: the place from the signed manifest. Clustering matches on
     * placeId + observerType + election day (PRD §4 F3.3). Optional only
     * until cluster.ts moves to v0.4; then required, and observerType non-null.
     */
    placeId: Id.optional(),
    location: z.object({ point: LatLng, accuracyM: z.number().nonnegative() }).nullable(),
    observerType: IncidentType.nullable(),
    liveness: LivenessResult.nullable(),
    classifier: ClassifierResult.nullable(),
    duress: z.boolean(),
    pseudonymHash: Sha256Hex,
    /** Stable device-key thumbprint (Noah stores it with each report). */
    deviceThumbprint: z.string().min(1).max(512),
    /** Opaque storage key; never logged and never returned to the client. */
    mediaBlobKey: z.string().min(1).max(1024).nullable(),
  })
  .strict();
export type IncidentReportSnapshot = z.infer<typeof IncidentReportSnapshot>;

/**
 * One recorded review (PRD v0.4 F3.5): is it real, is the type right, what
 * happens now. Each one is also a custody-log entry.
 */
export const ReviewDecision = z.object({
  at: IsoDateTime,
  byUserId: Id,
  credible: z.boolean(),
  /** The analyst's correction, or null when the observer's type was kept. */
  correctedType: IncidentType.nullable(),
  outcome: ReviewOutcome,
  /** Who it went to, e.g. "INEC Lagos REC desk". Set only for "escalate". */
  escalatedTo: z.string().nullable(),
  comment: z.string().nullable(),
});
export type ReviewDecision = z.infer<typeof ReviewDecision>;

export const IncidentSummary = z.object({
  id: Id,
  /** @deprecated v0.4: use `latestReview` (null = needs review). */
  status: IncidentStatus,
  /**
   * The observers' type, or the analyst's correction once there is one.
   * v0.4: never the classifier's suggestion.
   */
  type: IncidentType,
  /** @deprecated v0.4: `latestReview?.correctedType` says whether it changed. */
  typeConfirmed: z.boolean(),
  /** v0.4: the polling unit or collation centre. Optional until clustering moves to v0.4. */
  place: PlaceRef.optional(),
  /** v0.4: the most recent review, or null when the incident needs review. */
  latestReview: ReviewDecision.nullable().optional(),
  /** v0.4: reports that arrived after `latestReview`; above 0 means "look again". */
  reportsSinceReview: z.number().int().min(0).optional(),
  wardId: Id,
  location: LocationView,
  /** Distinct valid pseudonyms. "multiWitness" when >= 3. */
  witnessCount: z.number().int().min(0),
  multiWitness: z.boolean(),
  /** One device key seen under 2+ pseudonyms in this incident. */
  collusionFlag: z.boolean(),
  /** At least one report in the incident was sent with the duress flag. */
  duress: z.boolean(),
  /** Reports that count. 0 when every report was rejected; those stay listed in the detail. */
  reportCount: z.number().int().min(0),
  firstReportAt: IsoDateTime,
  lastReportAt: IsoDateTime,
});
export type IncidentSummary = z.infer<typeof IncidentSummary>;

/**
 * GET /api/incidents   (roles: volunteer and up)
 * v0.4 order: duress first, then witnessCount descending, then oldest
 * firstReportAt first.
 */
export const ListIncidentsQuery = PageQuery.extend({
  /** @deprecated v0.4: use `review`. */
  status: IncidentStatus.optional(),
  type: IncidentType.optional(),
  stateId: Id.optional(),
  lgaId: Id.optional(),
  wardId: Id.optional(),
  placeId: Id.optional(),
  placeKind: PlaceKind.optional(),
  /** v0.4: "needs_review" = no review yet, or new reports since the last one. */
  review: z.union([z.literal("needs_review"), ReviewOutcome]).optional(),
  since: IsoDateTime.optional(),
});
export type ListIncidentsQuery = z.infer<typeof ListIncidentsQuery>;
export const ListIncidentsResponse = page(IncidentSummary);
export type ListIncidentsResponse = z.infer<typeof ListIncidentsResponse>;

/** @deprecated v0.4: use SubmitReviewRequest / ReviewDecision. */
export const ReviewAction = z.enum(["confirm", "correct", "escalate", "dismiss"]);
export type ReviewAction = z.infer<typeof ReviewAction>;

/** @deprecated v0.4: use ReviewDecision. */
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
  /** @deprecated v0.4: use `decisions`. */
  reviews: z.array(IncidentReview),
  /** v0.4: every review, oldest first. */
  decisions: z.array(ReviewDecision).optional(),
});
export type IncidentDetail = z.infer<typeof IncidentDetail>;

/**
 * POST /api/incidents/:id/reviews   (roles: vetted_analyst, legal) - v0.4 body.
 * Rules:
 * - not credible means the outcome must be "dismiss";
 * - "escalate" needs `escalatedTo`;
 * - "dismiss" needs a `comment` (the reason);
 * - `correctedType` must differ from the current type (omit it to keep the type).
 *   The last rule needs the incident, so the server checks it.
 */
export const SubmitReviewRequest = z
  .object({
    credible: z.boolean(),
    correctedType: IncidentType.optional(),
    outcome: ReviewOutcome,
    escalatedTo: z.string().trim().min(1).max(200).optional(),
    comment: z.string().trim().min(1).max(2000).optional(),
  })
  .superRefine((r, ctx) => {
    if (!r.credible && r.outcome !== "dismiss") {
      ctx.addIssue({
        code: "custom",
        path: ["outcome"],
        message: "an incident that isn't credible can only be dismissed",
      });
    }
    if (r.outcome === "escalate" && r.escalatedTo === undefined) {
      ctx.addIssue({ code: "custom", path: ["escalatedTo"], message: "say who it went to" });
    }
    if (r.outcome !== "escalate" && r.escalatedTo !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["escalatedTo"],
        message: "only escalations have a recipient",
      });
    }
    if (r.outcome === "dismiss" && r.comment === undefined) {
      ctx.addIssue({ code: "custom", path: ["comment"], message: "give a reason for dismissing" });
    }
  });
export type SubmitReviewRequest = z.infer<typeof SubmitReviewRequest>;

export const SubmitReviewResponse = z.object({
  decision: ReviewDecision,
  incident: IncidentDetail,
});
export type SubmitReviewResponse = z.infer<typeof SubmitReviewResponse>;

/** @deprecated v0.4: use SubmitReviewRequest. */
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
