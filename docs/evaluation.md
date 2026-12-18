# Evaluation

What we measured, how, and what the numbers do and don't show. Run on 17 December 2026.

## Report classifier

The worker gives each report a suggested category, which a person confirms in the
situation room. Nothing is published on the classifier's word.

**Test set:** `workers/analysis/eval/classifier.jsonl`, 40 short reports, four for each of the
ten categories. Written in plain English and Pidgin, the way an observer might type a note or
speak into the camera. The observer's own category is left blank in all of them, because both
classifiers simply follow it when it's given.

**Command:**

```
cd workers/analysis
python -m uv run meridian-eval-classifier --cases eval/classifier.jsonl                      # keyword rules
python -m uv run meridian-eval-classifier --cases eval/classifier.jsonl --provider groq --delay 4
```

| Classifier                 | Correct | Accuracy | Macro F1 | Report                          |
| -------------------------- | ------- | -------- | -------- | ------------------------------- |
| Keyword rules (no model)   | 8 / 40  | 20%      | 0.15     | `eval/classifier.mock.json`     |
| Groq `openai/gpt-oss-120b` | 38 / 40 | 95%      | 0.95     | `eval/classifier.groq.json`     |
| Groq `openai/gpt-oss-20b`  | 35 / 40 | 87.5%    | 0.86     | `eval/classifier.groq-20b.json` |

**Where they go wrong**

- **Keyword rules** need the exact words ("bribe", "snatch", "BVAS"). Observers say "sharing
  5,000 naira notes" or "dem don carry the box run", so most reports fall through to "other".
- **gpt-oss-120b** missed two: a Pidgin vote-buying line ("Vote am first, show me, then come
  collect your own") and a voting booth placed facing a window. It called both violence.
- **gpt-oss-20b** called three of the four "declaration under duress" reports violence. That
  category is central to Meridian, so the worker defaults to the larger model.

**What this doesn't show**

- 40 cases is small: one more miss moves accuracy by 2.5 points.
- We wrote the reports and the labels ourselves, after seeing the keyword list. Real reports
  are messier, longer and sometimes in Hausa, Yoruba or Igbo, which this set doesn't cover.
- One run per model. We didn't measure how much answers vary between runs.
- Text only. Groq's models don't read images, so keyframes aren't sent. The Azure OpenAI
  classifier does read keyframes and hasn't been measured yet.

## Speech-to-text

With `TRANSCRIBER=groq` the worker sends a video or voice note to Groq's
`whisper-large-v3-turbo` and passes the transcript to the classifier.

**Checked:** the request format end to end. A computer-voice clip, encoded as WebM/Opus the way
the phone records, came back word for word.

**Not measured:** real speech from a polling unit, with crowd noise, Pidgin or other languages.
The demo clips have no audio track. Until we record some, we have no accuracy figure.

If transcription fails, the report is still analysed without a transcript.

## Voter assistant

Without a model, matching questions to the 26 INEC clauses: 26 of 26 on the tuning set and
31 of 32 held out, with no wrong rule given. See `docs/voter-assistant.md`. The model's wording
and translations have no measured accuracy yet; they're labelled as machine output in the app.

## Limits of the Groq free plan

Each Groq model on our key allows **100 requests a day** and a small number per minute. The
incident brief, the voter assistant and the classifier all default to `gpt-oss-120b`, so they
share those 100. That is enough for a demo, not for election day. Azure OpenAI is the
production plan (see `docs/ai-plan.md`); Groq is the fallback until it's set up. To spread the
load, set `CLASSIFIER_MODEL=openai/gpt-oss-20b`, at the cost noted above.
