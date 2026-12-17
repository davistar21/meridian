# AI in Meridian: proposal and plan

## Proposal

Meridian should use AI where it protects evidence and people, with a person making every final call. First, switch on what's built: an Azure OpenAI deployment powers the analyst's incident brief, classifies reports from their notes and frames, and answers voters' questions in Pidgin, Hausa, Yoruba and Igbo. Second, verify footage: screen-replay and motion checks will run on every video; real-clip testing will tune them. Third, transcribe observers' spoken reports with Azure speech models so analysts can search them. Models never receive locations or observer identities, and every AI output is labelled, measured and published openly with its error rates.

## Where things stand (16 Dec)

| AI feature                                                                       | Code                                                                     | Live site                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| Incident brief: an agent that looks things up for the analyst and drafts a brief | Done; Groq or Azure OpenAI (`server/ai/chat.ts`)                         | Off: shows a labelled practice brief         |
| Voter "Ask or check": translations and AI suggestions on claims                  | Done; Azure OpenAI or Groq (`docs/voter-assistant.md`)                   | Off: English only, rules-based matching      |
| Incident classifier: reads the note, transcript and key frames                   | Done; `CLASSIFIER_PROVIDER=azure` needs a deployment that accepts images | Off: keyword rules                           |
| Screen-replay and motion checks on video                                         | Done in PR #45 (`docs/liveness.md`)                                      | Not deployed; not yet tested on real footage |
| Speech to text                                                                   | Local Whisper only, too slow on the 2-CPU VM                             | Off (`TRANSCRIBER=none`)                     |
| Evaluation numbers                                                               | Harnesses exist (`meridian-eval-classifier`, `meridian-eval-liveness`)   | None yet                                     |

## Plan

1. **Switch on what's built** (half a day, mostly configuration)
   - Create an Azure OpenAI resource in the team resource group, with one deployment of a small model that reads images, such as `gpt-4o-mini`.
   - On the VM, set `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` and `CLASSIFIER_PROVIDER=azure`, then redeploy. The brief, the voter assistant and the classifier all pick it up.
   - If Azure OpenAI isn't allowed in the resource group, Groq covers the brief and the voter assistant, but not the image classifier.
2. **Measure it** (half a day)
   - Run the classifier and voter evaluations against the real model.
   - Write `docs/evaluation.md` with the numbers and the failures.
3. **Real-footage test of the video checks** (half a day once clips exist)
   - Film 10–20 s clips on a few phones: live scenes, including under fluorescent light, and video played on screens and filmed.
   - Run `meridian-extract-features` then `meridian-eval-liveness`, and report the numbers in `docs/liveness.md`.
   - Tune thresholds only on a separate set of clips from the one reported.
4. **Speech to text through Azure** (about a day)
   - Replace local Whisper with an Azure transcription deployment, so transcripts reach the classifier and the brief.
   - Measure accuracy on Pidgin, Hausa and Yoruba before relying on it.

## Rules that don't change

- A person decides every incident and every claim verdict. AI output is advice, labelled as such.
- Models never see a report's exact location or the observer's code name.
- Questions from voters aren't stored; claims are stored without the sender.
- Before step 1, check two things in the Azure portal:
  - **Region:** if South Africa North doesn't offer the model, frames and text go to another region. Say so in the privacy note.
  - **Approval:** the organisers ask for approval before costly resources. Pay-per-use on a small model is cheap, but tell them.
