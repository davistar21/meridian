import {
  aiAnswer,
  aiTranslate,
  aiVerdict,
  resetVoterAi,
  voterAiEnabled,
} from "../src/server/voter/ai";
import { CLAIMS, HELD_OUT } from "../src/server/voter/eval-cases";

/**
 * Score the configured model on the held-out questions and the claims. Makes
 * about 50 paid calls (around $0.20), so it never runs in the test suite.
 * Counts what gets past the safety gate, which is what voters would see.
 */
if (!voterAiEnabled()) throw new Error("No AI model is configured");

const report: string[] = [];
function tally(name: string, rows: { text: string; ok: boolean; misled: boolean; got: string }[]) {
  const right = rows.filter((r) => r.ok).length;
  report.push(
    `${name}: ${right}/${rows.length} right, ${rows.filter((r) => r.misled).length} wrong`,
  );
  for (const r of rows)
    if (!r.ok) report.push(`  ${r.misled ? "WRONG" : "missed"}: ${r.text} -> ${r.got}`);
}

const answers = [];
for (const [text, expected] of HELD_OUT) {
  resetVoterAi();
  const got = await aiAnswer(text);
  const ok =
    expected === null
      ? got === null
      : got !== null && got.clauses.some((c) => [expected].flat().includes(c));
  answers.push({ text, ok, misled: !ok && got !== null, got: got?.clauses.join(",") ?? "none" });
}
tally("Questions", answers);

const verdicts = [];
for (const [text, expected] of CLAIMS) {
  resetVoterAi();
  const got = (await aiVerdict(text))?.verdict ?? null;
  verdicts.push({
    text,
    ok: got === expected,
    misled: got !== expected && got !== null,
    got: got ?? "none",
  });
}
tally("Claims", verdicts);

// No score for these: a fluent speaker has to read them.
const sample = "Voting closes at 2:30pm. If you are already on the queue, you can still vote.";
for (const language of ["pcm", "ha", "yo", "ig"] as const) {
  report.push(
    `${language}: ${(await aiTranslate(sample, language))?.text ?? "rejected by the gate"}`,
  );
}
process.stdout.write(`${report.join("\n")}\nEVAL_DONE\n`);
