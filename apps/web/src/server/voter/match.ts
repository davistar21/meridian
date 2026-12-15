import { CORPUS, type CorpusEntry } from "./corpus";
import { topicTokens } from "./text";

/**
 * Finds the clause that answers a question by weighted word overlap. Small,
 * explainable and free; a corpus this size doesn't need a search service.
 */
const docs = CORPUS.map((entry) => ({
  entry,
  strong: new Set(topicTokens(`${entry.heading} ${entry.asks}`)),
  weak: new Set(topicTokens(`${entry.answer} ${entry.quote}`)),
}));

const frequency = new Map<string, number>();
for (const d of docs) {
  for (const t of new Set([...d.strong, ...d.weak])) frequency.set(t, (frequency.get(t) ?? 0) + 1);
}

/** Rare words say more. Words the corpus has never seen count most: they mean "off topic". */
const weight = (t: string) => Math.log(1 + docs.length / (frequency.get(t) ?? 0.5));

export interface Match {
  entry: CorpusEntry;
  /** 0 to 1: how much of the question this clause speaks to. */
  score: number;
}

export function rank(text: string): Match[] {
  const query = topicTokens(text);
  const total = query.reduce((sum, t) => sum + weight(t), 0);
  if (total === 0) return [];
  return docs
    .map(({ entry, strong, weak }) => ({
      entry,
      score:
        query.reduce((sum, t) => sum + weight(t) * (strong.has(t) ? 1 : weak.has(t) ? 0.6 : 0), 0) /
        total,
    }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.clause - b.entry.clause);
}

/** Below this we say we don't know. See eval.test.ts for how it was chosen. */
export const ANSWER_THRESHOLD = 0.6;

/** Asked often, and not in these rules. "register" alone would match the eligibility clause. */
const ELSEWHERE =
  /\b(?:registration|register (?:to|for|as)|(?:collect|get|replace|renew|transfer)\b.{0,12}\b(?:pvc|card))\b/i;

export function bestMatch(text: string): Match | null {
  if (ELSEWHERE.test(text)) return null;
  const [top] = rank(text);
  return top && top.score >= ANSWER_THRESHOLD ? top : null;
}
