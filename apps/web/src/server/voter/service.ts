import "server-only";
import type {
  AskResponse,
  CheckClaimResponse,
  ReviewVoterClaimRequest,
  VoterClaim,
  VoterLanguage,
} from "@meridian/core";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import { voterClaims } from "../db/schema";
import { ApiError, notFound } from "../http/errors";
import { aiAnswer, aiTranslate, aiVerdict } from "./ai";
import { entryFor, sourcesFor } from "./corpus";
import { bestMatch, rank } from "./match";
import { claimKey, isPartisan, scrub, similarity } from "./text";

/** Answer a voter's question from the INEC clauses, or say we don't know. Stores nothing. */
export async function askQuestion(text: string, language: VoterLanguage): Promise<AskResponse> {
  const question = scrub(text);
  const none = { text: null, translation: null, sources: [], ai: false };
  if (isPartisan(question)) return { outcome: "refused", ...none };

  const drafted = await aiAnswer(question);
  const match = drafted ? null : bestMatch(question);
  const answer = drafted ?? (match && { text: match.entry.answer, clauses: [match.entry.clause] });
  if (!answer) return { outcome: "not_covered", ...none };
  return {
    outcome: "answered",
    text: answer.text,
    translation: await aiTranslate(answer.text, language),
    sources: sourcesFor(answer.clauses),
    ai: drafted !== null,
  };
}

type ClaimRow = typeof voterClaims.$inferSelect;

/** New claims accepted per minute, site-wide. Known claims are always answered. */
const NEW_CLAIMS_PER_MINUTE = 60;
const SIMILAR = 0.6;
/** Enough to show a clause as "may be relevant", never as a verdict. */
const RELATED = 0.3;

const relatedTo = (claim: string) =>
  sourcesFor(
    rank(claim)
      .filter((m) => m.score >= RELATED)
      .slice(0, 2)
      .map((m) => m.entry.clause),
  );

/** Count the claim, adding it to the review queue the first time. */
async function record(db: Db, text: string, key: string): Promise<ClaimRow> {
  const [seen] = await db
    .update(voterClaims)
    .set({ timesSeen: sql`${voterClaims.timesSeen} + 1`, lastSeenAt: new Date() })
    .where(eq(voterClaims.key, key))
    .returning();
  if (seen) return seen;
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(voterClaims)
    .where(sql`${voterClaims.firstSeenAt} > now() - interval '1 minute'`);
  if ((recent?.n ?? 0) >= NEW_CLAIMS_PER_MINUTE) {
    throw new ApiError("rate_limited", "Too many new claims right now. Try again in a minute");
  }
  const [added] = await db
    .insert(voterClaims)
    .values({ text, key })
    // Two people sent it at the same moment.
    .onConflictDoUpdate({
      target: voterClaims.key,
      set: { timesSeen: sql`${voterClaims.timesSeen} + 1`, lastSeenAt: new Date() },
    })
    .returning();
  if (!added) throw new Error("voter claim upsert returned no row");
  return added;
}

async function similarReviewed(db: Db, text: string, key: string) {
  const reviewed = await db
    .select({ text: voterClaims.text, key: voterClaims.key, verdict: voterClaims.verdict })
    .from(voterClaims)
    .where(isNotNull(voterClaims.reviewedAt))
    .orderBy(desc(voterClaims.lastSeenAt))
    .limit(300);
  const [top] = reviewed
    .filter((c) => c.key !== key)
    .map((c) => ({ ...c, score: similarity(text, c.text) }))
    .filter((c) => c.score >= SIMILAR)
    .sort((a, b) => b.score - a.score);
  return top?.verdict ? { text: top.text, verdict: top.verdict } : null;
}

/**
 * Check a claim. A person's verdict comes first. Without one, a model may
 * offer a labelled suggestion; otherwise the claim is unverified. Either way
 * it goes to the review queue.
 */
export async function checkClaim(
  db: Db,
  text: string,
  language: VoterLanguage,
): Promise<CheckClaimResponse> {
  const claim = scrub(text);
  const key = claimKey(claim);
  if (!key) throw new ApiError("bad_request", "Type the claim in words");

  const row = await record(db, claim, key);
  if (row.verdict && row.explanation) {
    return {
      verdict: row.verdict,
      decidedBy: "reviewer",
      explanation: row.explanation,
      translation: await aiTranslate(row.explanation, language),
      sources: sourcesFor(row.clauses ?? []),
      similar: null,
    };
  }

  const similar = await similarReviewed(db, claim, key);
  // Claims naming a party go to people only.
  const suggestion = isPartisan(claim) ? null : (row.suggestion ?? (await aiVerdict(claim)));
  if (suggestion && !row.suggestion) {
    await db.update(voterClaims).set({ suggestion }).where(eq(voterClaims.id, row.id));
  }
  if (suggestion) {
    return {
      verdict: suggestion.verdict,
      decidedBy: "ai",
      explanation: suggestion.explanation,
      translation: await aiTranslate(suggestion.explanation, language),
      sources: sourcesFor(suggestion.clauses),
      similar,
    };
  }
  return {
    verdict: "unverified",
    decidedBy: "nobody",
    explanation: null,
    translation: null,
    sources: relatedTo(claim),
    similar,
  };
}

function toClaim(r: ClaimRow): VoterClaim {
  return {
    id: r.id,
    text: r.text,
    timesSeen: r.timesSeen,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    suggestion: r.suggestion,
    review:
      r.verdict && r.explanation && r.reviewedAt
        ? {
            verdict: r.verdict,
            explanation: r.explanation,
            clauses: r.clauses ?? [],
            at: r.reviewedAt.toISOString(),
          }
        : null,
    related: relatedTo(r.text),
  };
}

/** The review queue: unreviewed first, then the claims most people are asking about. */
export async function listClaims(db: Db): Promise<VoterClaim[]> {
  const rows = await db
    .select()
    .from(voterClaims)
    .orderBy(
      sql`${voterClaims.reviewedAt} is not null`,
      desc(voterClaims.timesSeen),
      desc(voterClaims.lastSeenAt),
    )
    .limit(200);
  return rows.map(toClaim);
}

/** Save a person's verdict. Everyone who sends the same claim sees it from now on. */
export async function reviewClaim(
  db: Db,
  id: string,
  userId: string,
  input: ReviewVoterClaimRequest,
): Promise<VoterClaim> {
  if (input.clauses.some((n) => !entryFor(n))) {
    throw new ApiError("bad_request", "That clause isn't in the voter rules we hold");
  }
  const [row] = await db
    .update(voterClaims)
    .set({ ...input, reviewedBy: userId, reviewedAt: new Date() })
    .where(eq(voterClaims.id, id))
    .returning();
  if (!row) throw notFound("Claim");
  return toClaim(row);
}

/** Remove a claim: personal details or abuse that shouldn't be kept. */
export async function deleteClaim(db: Db, id: string): Promise<void> {
  const gone = await db
    .delete(voterClaims)
    .where(eq(voterClaims.id, id))
    .returning({ id: voterClaims.id });
  if (gone.length === 0) throw notFound("Claim");
}
