# Voter assistant: how it works and how well

`/ask` lets anyone ask how voting works or check a claim they were sent. It covers the "Ballot Check" plan (track 1) inside Meridian.

## How it works

| Plan step              | What does it here                                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intake and safety gate | Plain code in `server/voter/text.ts`. Removes links, emails, phone and ID numbers. Refuses questions about parties, candidates or who will win.                                                             |
| Answer                 | 26 clauses of INEC's 2026 Regulations in `server/voter/corpus.ts`, each with its exact words and page. No close match means "we don't have an official answer", never a guess.                              |
| Claim check            | A reviewer's verdict if there is one for those exact words. Otherwise "unverified", with clauses that may be relevant.                                                                                      |
| Human review           | `/dashboard/claims`. Only a vetted analyst can publish a verdict, and "supported" or "false" must name a clause.                                                                                            |
| Trend watcher          | The same queue counts how often each claim is sent and lists the most asked first.                                                                                                                          |
| Translation            | Pidgin, Hausa, Yoruba and Igbo, on when an AI model is configured, as it is on the live site. Always labelled as machine translation with the English beside it. No native speaker has reviewed the output. |

A model (Azure OpenAI or Groq, the same settings as the incident brief) is optional. The live site has used Azure OpenAI (`gpt-5.4-mini`) since 30 December 2026. When on, the model may word answers, suggest verdicts and translate. Its text is dropped if it cites a clause we don't hold, uses a number the clause doesn't contain, names a party or adds a link. A suggested verdict is shown as "AI suggestion" until a person confirms it.

Azure AI Search, Functions, Language, Translator and Content Safety from the plan are not used. Twenty-six clauses fit in memory, and those services would add cost and approval steps.

## Accuracy without a model

Run on 15 Dec 2026 by `server/voter/eval.test.ts`:

| Set                                                     | Right    | Answered with the wrong rule |
| ------------------------------------------------------- | -------- | ---------------------------- |
| Tuning (26 questions, rules adjusted until they passed) | 26 of 26 | 0                            |
| Held out (32 questions, not used for tuning)            | 31 of 32 | 0                            |

The miss: "Can they put a polling unit inside a church?" gets "we don't have an official answer".

What these numbers don't show:

- The same author wrote the clauses' matching words and the questions, so real voters will phrase things in ways this misses. Expect a lower score.
- All questions are in English. Without a model, Pidgin, Hausa, Yoruba and Igbo questions mostly won't match.

## Accuracy with the model

One run of `eval:voter-ai` on the live server with Azure `gpt-5.4-mini`, 30 Dec 2026:

| Set                | Right    | Wrong | Gave nothing |
| ------------------ | -------- | ----- | ------------ |
| Held-out questions | 28 of 32 | 0     | 4            |
| Claims             | 12 of 14 | 0     | 2            |

When the model gives nothing, a question falls back to the matching above and a claim stays "unverified". We wrote the questions and claims ourselves, and this is a single run. Translations have no accuracy figure: no native speaker has checked them. More in [evaluation](evaluation.md).

## Limits

- The clauses were copied from a scanned PDF and compared by eye with the page images. If INEC amends the Regulations, `corpus.ts` must be updated by hand.
- A verdict applies only to the same words in the same order. A reworded claim is shown the similar one but stays unverified.
- Removing phone and ID numbers doesn't catch names. Reviewers can delete a claim that contains one.
- There's no limit per visitor, because Meridian doesn't identify visitors. There are site-wide limits on new claims and model calls.
