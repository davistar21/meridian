# How Meridian works

Written 25 December 2026, from the code on `main` (`228d5e6`). Where the [plan](PRD.md) and the code differ, this page describes the code. For what we store and who sees it, read [privacy and security](privacy-security.md).

## The problem

Election observers film what goes wrong at polling units. Three things then get in the way:

1. **People can't trust the footage.** It may be old, edited, or from somewhere else.
2. **Observers can be identified.** Sending a clip by chat gives away who filmed it.
3. **The footage is hard to use.** A situation room gets hundreds of clips and has to work out which show the same event and which could stand up in court.

Meridian lets an accredited observer send evidence that can be checked, without the report naming them. It groups reports into incidents, puts a person in charge of every decision, and produces a file anyone can check offline.

## The steps

```mermaid
flowchart LR
  A[Accredit the observer] --> B[Record on the phone]
  B --> C[Check on arrival]
  C --> D[Group into incidents]
  D --> E[A person reviews]
  E --> F[Evidence pack]
  F --> G[Anyone checks it offline]
```

### 1. Accredit the observer

The civil society organisation (CSO) checks who the observer is, using its own process.

- **The name is sealed first.** The officer's browser, or the observer's phone in a group session, encrypts the details before sending them. The key is split three ways, and any two of the three keyholders can open it.
- **The phone gets a code name.** It makes a random code name and hides ("blinds") it. The server signs it without seeing it. This is an RSA blind signature (RFC 9474).
- **One code name per observer, per ward, per election day.** The database enforces this, so one enrolled person can't pose as several witnesses.

### 2. Record on the phone

The observer app runs in the phone's browser and opens without a connection once it has been loaded.

- **Live camera only.** The app has no option to choose an existing file.
- **Video is fingerprinted as it records.** Every 2 seconds, the new piece and its motion readings are hashed together with the hash before it. Changing any piece breaks the chain from that point. A photo is treated as one piece.
- **The observer chooses the polling unit and the type of incident.** The phone signs those choices with the times, GPS reading and fingerprints, so none can be changed later without the signature failing.
- **Reports wait, encrypted, until there is signal.** They send while the app is open.

### 3. Check on arrival

The server refuses a report unless all of these hold:

| Check                                                                 | What it stops                      |
| --------------------------------------------------------------------- | ---------------------------------- |
| The code name was signed by us, for this ward and day                 | Reports from people not accredited |
| The phone's signature and the chain of fingerprints are valid         | Details changed after recording    |
| The recording time is inside the election window                      | Footage dated to another day       |
| The polling unit is in the code name's ward                           | Reports about places not assigned  |
| The files were uploaded under the same code name, with the right size | Swapped or borrowed files          |
| The code name has sent fewer than 50 reports, and this isn't a repeat | Flooding                           |

A background worker then downloads the stored files and recomputes their fingerprints. If they don't match what the phone signed, the report is rejected and stops counting as a witness.

### 4. Look for signs of fake footage

Each check answers **pass**, **flag** or **inconclusive**. Missing data is never a pass.

| Check                                                 | Status today                                                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Distance from the ward, recording time, clock changes | Working                                                                                              |
| Does the picture move the way the phone moved?        | Always "inconclusive". The rule is written, but nothing yet feeds it data from the video and sensors |
| Does it look like a filmed screen?                    | Always "inconclusive", for the same reason                                                           |

[Pull request 45](https://github.com/davistar21/meridian/pull/45) adds the missing part. It isn't merged and hasn't been tested on real footage. Until then, **Meridian can't detect someone filming a screen.**

### 5. Group into incidents

Reports join one incident when they have the same polling unit, the same type and the same day. Neighbouring polling units stay separate. A dismissed incident takes no new reports.

- **Witnesses are counted by code name**, not by number of reports. Three or more is marked "multi-witness".
- **One phone behind several code names is flagged.** Each code name still counts as a witness, so the reviewer has to weigh the flag.

### 6. A person reviews

A vetted analyst or legal officer decides whether the incident is credible, corrects its type if needed, and picks one outcome: escalate, publish, send to legal, record only, or dismiss. The observer's original choice is kept. New reports on a reviewed incident put it back in the queue.

"Publish" records the decision. Meridian doesn't post anything itself.

### 7. Evidence pack

For incidents sent to them, a legal officer can build a zip file with the original media, signed details, sensor logs, check results, the log of who viewed the incident, and a draft Section 84 certificate for the officer to complete.

### 8. Check it offline

The [verifier](../tools/verifier/README.md) needs no internet and no Meridian server. It recomputes every fingerprint and signature, and names the 2-second piece that was altered. Compare the printed key codes with the CSO's official list too: without that, a pack forged from start to finish would pass.

## Voter questions

Anyone can ask how voting works, or check a claim, at `/ask`. Answers come from 26 clauses of INEC's 2026 Regulations and show the exact wording and page. If nothing matches closely, it says there is no official answer. It refuses questions about parties and candidates. Claims go to a person, and only their verdict is shown as confirmed. See [the voter assistant](voter-assistant.md).

## Where AI is used

| Use                                             | What it may do                         | Who decides             |
| ----------------------------------------------- | -------------------------------------- | ----------------------- |
| Suggest a report's type                         | Show a hint                            | Observer, then reviewer |
| Draft a summary of an incident                  | Read facts; it can't change any        | Reviewer                |
| Word voter answers, suggest verdicts, translate | Text from INEC clauses, labelled as AI | Reviewer, for verdicts  |
| Turn speech into text                           | Feed the type hint                     | Reviewer                |

**Live since 30 December 2026:** Azure OpenAI (`gpt-5.4-mini`) words voter answers, suggests verdicts, translates and drafts incident summaries. Type hints still come from simple keyword rules, and speech to text is off, because both would send observers' own words or recordings to an AI provider. Signatures, fingerprints, grouping and witness counts never use AI.

## What we measured

| Part                                         | Result                     | Keep in mind                                                                         |
| -------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------ |
| Voter answers without AI, held-out questions | 31 of 32, no wrong rule    | English only, and we wrote the questions                                             |
| Voter answers with AI, same questions        | 28 of 32, no wrong rule    | In the other 4 the AI gave nothing, and the site fell back to its written answers    |
| Claim verdicts with AI                       | 12 of 14, no wrong verdict | The other 2 stayed "unverified". We wrote the claims                                 |
| Type hints, `gpt-5.4-mini` on Azure          | 39 of 40                   | One request failed; no wrong type. Not switched on. We wrote the 40 reports; one run |
| Type hints, keyword rules (live now)         | 8 of 40                    | Too weak to rely on                                                                  |
| Type hints, `gpt-oss-120b` on Groq           | 38 of 40                   | We wrote the 40 reports; one run                                                     |
| Fake-footage checks                          | **Not measured**           | Needs real and screen-filmed clips from several phones                               |
| Speech to text, translations                 | **Not measured**           | No recordings or native-speaker review yet                                           |

Method and mistakes are in [evaluation](evaluation.md).

## What Meridian can't do

- **Prove an event happened.** It shows that a file hasn't changed since an accredited phone signed it. People still have to judge what it shows.
- **Stop observers who agree to lie together.** Real observers, each with a code name, can support a false report.
- **Prove the phone is genuine.** A modified phone could feed false video or GPS to the browser.
- **Take reports from collation centres.** Only polling units are supported.
- **Show real public totals.** The public summary address still returns sample data.
- **Send voice notes from the phone.** The server accepts them, but the app only sends typed notes.
