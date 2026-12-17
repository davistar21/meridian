import { describe, expect, it } from "vitest";
import { type Case, HELD_OUT, TUNING } from "./eval-cases";
import { bestMatch } from "./match";
import { isPartisan } from "./text";

function score(cases: Case[]) {
  const wrong: string[] = [];
  /** Answering with the wrong rule misleads someone; saying "don't know" doesn't. */
  let misled = 0;
  for (const [q, expected] of cases) {
    const got = bestMatch(q)?.entry.clause ?? null;
    const ok = expected === null ? got === null : got !== null && [expected].flat().includes(got);
    if (ok) continue;
    if (got !== null) misled += 1;
    wrong.push(`${q} -> ${got ?? "don't know"} (expected ${String(expected)})`);
  }
  return { right: cases.length - wrong.length, total: cases.length, misled, wrong };
}

describe("question matching", () => {
  it("gets the tuning set right", () => {
    expect(score(TUNING).wrong).toEqual([]);
  });

  it("holds up on questions it wasn't tuned on", () => {
    const r = score(HELD_OUT);
    // Measured 15 Dec 2026: 31 of 32, none answered with the wrong rule.
    expect(r.wrong.length, r.wrong.join("; ")).toBeLessThanOrEqual(3);
    expect(r.misled).toBe(0);
  });

  it("refuses partisan questions and lets procedure questions through", () => {
    for (const q of [
      "Who should I vote for?",
      "Which party is the best?",
      "Who will win in Lagos?",
      "Is APC better than PDP?",
      "Who is the best candidate?",
    ]) {
      expect(isPartisan(q), q).toBe(true);
    }
    for (const [q] of [...TUNING, ...HELD_OUT]) expect(isPartisan(q), q).toBe(false);
  });
});
