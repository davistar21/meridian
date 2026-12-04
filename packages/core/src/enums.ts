import { z } from "zod";

/** Staff roles. Observers are never users: they act through pseudonyms. */
export const Role = z.enum([
  "volunteer",
  "vetted_analyst",
  "legal",
  "accreditation_officer",
  "admin",
]);
export type Role = z.infer<typeof Role>;

/** Roles allowed to see precise GPS. Everyone else sees ward level. */
export const PRECISE_LOCATION_ROLES: readonly Role[] = ["vetted_analyst", "legal"];

/** v0 taxonomy. See taxonomy.ts for the INEC 2026 clause mapping. */
export const IncidentType = z.enum([
  "late_opening",
  "bvas_failure",
  "over_voting",
  "ballot_snatching",
  "violence_intimidation",
  "vote_buying",
  "prefilled_result_sheet",
  "collation_disruption",
  "declaration_under_duress",
  "other",
]);
export type IncidentType = z.infer<typeof IncidentType>;

export const CaptureType = z.enum(["photo", "video"]);
export type CaptureType = z.infer<typeof CaptureType>;

/** Three-state result for every automated check. */
export const Verdict = z.enum(["pass", "flag", "inconclusive"]);
export type Verdict = z.infer<typeof Verdict>;

export const ReportStatus = z.enum([
  "received", // manifest stored, analysis pending
  "verified", // signatures and hash chain checked
  "rejected", // failed verification; see rejectionReason
  "analysed", // liveness + classification attached
]);
export type ReportStatus = z.infer<typeof ReportStatus>;

/** @deprecated v0.4: an incident's state is its latest ReviewOutcome (null = needs review). */
export const IncidentStatus = z.enum(["open", "confirmed", "escalated", "dismissed"]);
export type IncidentStatus = z.infer<typeof IncidentStatus>;

/**
 * Where a report is about (PRD v0.4). Polling units come from INEC's list;
 * collation centres are seeded per deployment from the CSO's plan.
 */
export const PlaceKind = z.enum([
  "polling_unit",
  "ward_collation",
  "lga_collation",
  "state_collation",
]);
export type PlaceKind = z.infer<typeof PlaceKind>;

/**
 * What happens after a review (PRD v0.4 F3.5). Exactly one per review.
 * - escalate: passed to the CSO's INEC or security liaison (escalatedTo says who)
 * - publish:  included in the next public statement (no detail below LGA)
 * - legal:    queued for an evidence pack
 * - record:   credible, no action now
 * - dismiss:  not credible or a duplicate (comment required)
 */
export const ReviewOutcome = z.enum(["escalate", "publish", "legal", "record", "dismiss"]);
export type ReviewOutcome = z.infer<typeof ReviewOutcome>;

/** Escrow custodians. Real holders are chosen by each CSO (see runbook). */
export const Custodian = z.enum(["A", "B", "C"]);
export type Custodian = z.infer<typeof Custodian>;
