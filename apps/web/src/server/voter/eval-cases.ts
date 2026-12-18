/**
 * How often the plain (no AI) path picks the right clause or rightly stays
 * silent. TUNING was used to set the threshold and word lists. HELD_OUT was
 * written before the first run and must not be used for tuning: it is the
 * number to quote. Expected: a clause, several acceptable ones, or null for
 * "we don't know" (registration, results, prices and so on aren't in the rules).
 */
export type Case = [question: string, expected: number | number[] | null];

export const TUNING: Case[] = [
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
  // Added 18 Dec 2026 after asking the live site common questions.
  ["Where do I vote?", 16],
  ["What should I bring to the polling unit?", 5],
  ["Can I bring my phone to the polling unit?", 33],
  ["Can I vote if I'm on the queue at 2:30?", [21, 37]],
  ["Can I join the queue after 2:30?", 37],
  ["What do the police do at the polling unit?", 7],
  ["Thugs are attacking voters, what do I do?", [7, 32]],
  ["Someone is causing trouble at my polling unit", [32, 7]],
  // Not in these rules: the Electoral Act or INEC's website covers them.
  ["Is vote buying illegal?", null],
  ["How do I find my polling unit?", null],
  ["Can soldiers be at polling units?", null],
];

export const HELD_OUT: Case[] = [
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

/**
 * Claims for the AI path only (`scripts/voter-ai-eval.ts`). null: the rules don't
 * settle it, so the model must not give a verdict. Written before any model saw them.
 */
export const CLAIMS: [claim: string, expected: "supported" | "false" | null][] = [
  ["If you are on the queue by 2:30pm you can still vote", "supported"],
  ["You can vote at any polling unit in your state", "false"],
  ["Voting will close at 5pm", "false"],
  ["Phones are not allowed inside the voting cubicle", "supported"],
  ["Your wife can vote for you if you give her your PVC", "false"],
  ["Pregnant women can go to the front of the queue", "supported"],
  ["A blind voter can bring someone to help them", "supported"],
  ["You must write your name on the ballot paper", "false"],
  ["The result must be pasted at the polling unit", "supported"],
  ["If BVAS fails you can vote without being accredited", "false"],
  ["INEC has cancelled the election in Kano", null],
  ["Thugs snatched a ballot box in my area this morning", null],
  ["INEC will pay every voter 5000 naira", null],
  ["The INEC chairman has resigned", null],
];
