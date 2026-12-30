# AI in Meridian: proposal and plan

## Proposal

Meridian should use AI where it protects evidence and people, with a person making every final call. First, and live today, Azure OpenAI drafts the analyst's incident brief and answers voters' questions in Pidgin, Hausa, Yoruba and Igbo. Second, verify footage: screen-replay and motion checks will run on every video; real-clip testing will tune them. Third, transcribe observers' spoken reports with Azure speech models so analysts can search them. Models never receive GPS positions or observer identities, and every AI output is labelled, measured and published openly with its error rates.

## Where things stand (31 Dec)

Azure OpenAI (`gpt-5.4-mini`) has been on since 30 December. Scores and their limits are in `docs/evaluation.md`.

| AI feature                                                                       | Live site                | Measured                                        |
| -------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------- |
| Incident brief: an agent that looks things up for the analyst and drafts a brief | **On**                   | Not scored                                      |
| Voter "Ask or check": worded answers and AI suggestions on claims                | **On**                   | Questions 28 of 32, claims 12 of 14, none wrong |
| Voter translations: Pidgin, Hausa, Yoruba and Igbo                               | **On**                   | No native speaker has checked them              |
| Report type hints from the note and transcript                                   | Off: word rules instead  | 39 of 40 with Azure                             |
| Screen-replay and motion checks on video                                         | Not deployed (PR #45)    | Not tested on real footage                      |
| Speech to text                                                                   | Off (`TRANSCRIBER=none`) | One synthetic clip only                         |

## Plan

1. **Switch on what's built: done**, except report type hints. They send observers' notes to the model, so the team has to decide. To turn them on, redeploy with `CLASSIFIER_PROVIDER=azure`.
2. **Measure it: done** for voter answers, claims and type hints. Still to do: score the brief, and have native speakers check the translations.
3. **Real-footage test of the video checks** (half a day once clips exist)
   - Film 10–20 s clips on a few phones: live scenes, including under fluorescent light, and video played on screens and filmed.
   - Run `meridian-extract-features` then `meridian-eval-liveness`, and report the numbers in `docs/liveness.md`.
   - Tune thresholds only on a separate set of clips from the one reported.
4. **Speech to text** (about a day)
   - Groq's hosted Whisper is wired up as an option; an Azure transcription deployment would keep recordings with one provider.
   - Measure accuracy on Pidgin, Hausa and Yoruba, and get the CSO's agreement, before turning it on.

## Rules that don't change

- A person decides every incident and every claim verdict. AI output is advice, labelled as such.
- Models never see a report's GPS position or the observer's code name.
- Questions from voters aren't stored; claims are stored without the sender.
- The model is a Global Standard deployment, so Microsoft may process requests outside South Africa. The privacy page says so.
