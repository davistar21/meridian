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

/** v0 taxonomy. Each type will cite its clause in INEC's 2026 Conduct of Elections guidelines. */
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

export const IncidentStatus = z.enum(["open", "confirmed", "escalated", "dismissed"]);
export type IncidentStatus = z.infer<typeof IncidentStatus>;

/** Escrow custodians. Real holders are chosen by each CSO (see runbook). */
export const Custodian = z.enum(["A", "B", "C"]);
export type Custodian = z.infer<typeof Custodian>;
