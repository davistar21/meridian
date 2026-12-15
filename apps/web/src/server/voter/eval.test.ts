import { describe, expect, it } from "vitest";
import { bestMatch } from "./match";
import { isPartisan } from "./text";

/**
 * How often the plain (no AI) path picks the right clause or rightly stays
 * silent. TUNING was used to set the threshold and word lists. HELD_OUT was
 * written before the first run and must not be used for tuning: it is the
 * number to quote. Expected: a clause, several acceptable ones, or null for
 * "we don't know" (registration, results, prices and so on aren't in the rules).
 */
type Case = [question: string, expected: number | number[] | null];

const TUNING: Case[] = [
  ["What time does voting start?", 21],
  ["When do polls close?", 21],
  ["Can I vote without a PVC?", 5],
  ["Can I take my phone into the voting cubicle?", 33],
  ["What happens if BVAS does not recognise my fingerprint?", 22],
  ["Can I vote in a different polling unit?", 16],
  ["My ballot paper is spoilt, can I get another?", 30],
  ["Do pregnant women have to queue?", 28],
  ["Can someone help a blind person to vote?", 27],
  ["What if the BVAS machine stops working?", 26],
  ["Are results uploaded to IReV?", 40],
  ["How do I register to vote?", null],
  ["Where do I collect my PVC?", null],
  ["What is the weather in Lagos?", null],
  ["How much does a ballot paper cost?", null],
];

const HELD_OUT: Case[] = [
  ["I am still in the queue at 2:30pm, will they let me vote?", [21, 37]],
  ["Which day is the presidential election?", 2],
  ["Can a foreigner vote?", 5],
  ["Can they put a polling unit inside a church?", 9],
  ["Can I vote online?", 16],
  ["I moved to another state, where can I vote?", 16],
  ["Are journalists allowed in the polling unit?", 17],
  ["Must they show us the empty ballot box first?", 19],
  ["My thumbprint is not matching on the BVAS", 22],
  ["Can my brother vote with my PVC?", 25],
  ["BVAS battery died, do we vote tomorrow?", 26],
  ["Who can assist a disabled voter?", 27],
  ["Do old people get priority?", 28],
  ["Should I sign my name on the ballot?", 29],
  ["I made a mistake on my ballot paper", 30],
  ["What can I do about an underage voter?", 31],
  ["Can I snap my ballot paper with my phone?", 33],
  ["Do I fold the ballot paper?", 34],
  ["Can I wait and watch them count the votes?", [36, 39]],
  ["Can a party agent ask for a recount?", 39],
  ["Is electronic transmission of results mandatory?", 40],
  ["Will the result be pasted at my polling unit?", 41],
  ["What happens when there are more votes than accredited voters?", 43],
  ["How do I change my name on my voter card?", null],
  ["How do I transfer my registration to another state?", null],
  ["What is the salary of a senator?", null],
  ["How many registered voters are there in Kano?", null],
  ["Is there a curfew on election day?", null],
  ["How do I become a presiding officer?", null],
  ["Who is the INEC chairman?", null],
  ["Can I drink alcohol on election day?", null],
  ["How do I download the INEC app?", null],
];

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
