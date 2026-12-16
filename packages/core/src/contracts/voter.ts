import { z } from "zod";
import { Id, IsoDateTime } from "../primitives";

/**
 * The voter side: anyone can ask how voting works, or check something they
 * were sent. No sign-in. Questions are never stored; claims are stored
 * without who sent them, so a person can review them.
 */

export const VoterLanguage = z.enum(["en", "pcm", "ha", "yo", "ig"]);
export type VoterLanguage = z.infer<typeof VoterLanguage>;

/** A clause of the INEC 2026 Regulations, word for word. */
export const VoterSource = z.object({
  clause: z.number().int().min(1).max(117),
  heading: z.string(),
  page: z.number().int().min(1),
  quote: z.string(),
});
export type VoterSource = z.infer<typeof VoterSource>;

/** Machine translation of the English text, which stays the reference. */
export const VoterTranslation = z.object({ language: VoterLanguage, text: z.string() });
export type VoterTranslation = z.infer<typeof VoterTranslation>;

/** Body of POST /api/voter/ask and POST /api/voter/check. */
export const VoterRequest = z.object({
  text: z.string().trim().min(3).max(500),
  language: VoterLanguage.default("en"),
});
export type VoterRequest = z.input<typeof VoterRequest>;

export const AskResponse = z.object({
  /** "refused": a question about who to support or who will win. */
  outcome: z.enum(["answered", "not_covered", "refused"]),
  text: z.string().nullable(),
  translation: VoterTranslation.nullable(),
  /** Never empty when answered. */
  sources: z.array(VoterSource),
  /** True when a model worded the answer; otherwise it is our written summary. */
  ai: z.boolean(),
});
export type AskResponse = z.infer<typeof AskResponse>;

export const ClaimVerdict = z.enum(["supported", "false", "unverified"]);
export type ClaimVerdict = z.infer<typeof ClaimVerdict>;

export const CheckClaimResponse = z.object({
  verdict: ClaimVerdict,
  /** Who stands behind the verdict. "nobody" always means unverified. */
  decidedBy: z.enum(["reviewer", "ai", "nobody"]),
  explanation: z.string().nullable(),
  translation: VoterTranslation.nullable(),
  /** Behind a verdict: what it rests on. Otherwise: rules that may be relevant. */
  sources: z.array(VoterSource),
  /** A reviewed claim with close but different wording. Its verdict may not apply. */
  similar: z.object({ text: z.string(), verdict: ClaimVerdict }).nullable(),
});
export type CheckClaimResponse = z.infer<typeof CheckClaimResponse>;

const Finding = z.object({
  verdict: ClaimVerdict,
  explanation: z.string(),
  clauses: z.array(z.number().int()),
});

/** One claim in the staff queue. */
export const VoterClaim = z.object({
  id: Id,
  text: z.string(),
  timesSeen: z.number().int().min(1),
  firstSeenAt: IsoDateTime,
  lastSeenAt: IsoDateTime,
  /** Drafted by a model, never confirmed. */
  suggestion: Finding.nullable(),
  review: Finding.extend({ at: IsoDateTime }).nullable(),
  /** Clauses that may be relevant, to save the reviewer a search. */
  related: z.array(VoterSource),
});
export type VoterClaim = z.infer<typeof VoterClaim>;

/** GET /api/voter/claims (vetted analyst, admin): unreviewed first, then most seen. */
export const ListVoterClaimsResponse = z.object({ items: z.array(VoterClaim) });
export type ListVoterClaimsResponse = z.infer<typeof ListVoterClaimsResponse>;

/** POST /api/voter/claims/:id/review (vetted analyst). Returns the updated VoterClaim. */
export const ReviewVoterClaimRequest = z
  .object({
    verdict: ClaimVerdict,
    explanation: z.string().trim().min(10).max(600),
    clauses: z.array(z.number().int().min(1).max(117)).max(4),
  })
  .refine((r) => r.verdict === "unverified" || r.clauses.length > 0, {
    message: "Name the clause that settles it",
    path: ["clauses"],
  });
export type ReviewVoterClaimRequest = z.infer<typeof ReviewVoterClaimRequest>;
