# Privacy and security

Written 25 December 2026, from the code on `main` (`228d5e6`). It covers what Meridian protects, what it stores, and what isn't good enough yet. For the product itself, read [how Meridian works](methodology.md).

**The live site holds made-up incidents only. It isn't ready for real observers until the gaps below are fixed.**

## Gaps to fix before real use

| Gap                                                                                                                                                           | Why it matters                                                                                                                                                                                                                                   | Fix                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **One phone key is used for every ward and day.** It is stored with each report and included in evidence packs.                                               | Code names change by ward and day, but the key doesn't. Anyone with the database or several packs can link one phone's reports. It doesn't reveal a name. Our privacy page and plan wrongly say reports are never linkable across wards or days. | Make a new key for each code name. The shared-phone flag would then need another method |
| **Every staff role gets exact distances.** Volunteers don't get the GPS point, but they do get its distance from the polling unit and from the ward's centre. | Two distances from known places narrow the spot to about two points                                                                                                                                                                              | Send distances only to vetted analysts and legal officers, or round them                |
| **The safety PIN doesn't alert anyone.** It opens a calculator and keeps sending waiting reports, but no duress signal is sent.                               | The situation room won't know an observer is in danger. The duress incident in the demo is sample data                                                                                                                                           | Send a signal when the safety PIN is used                                               |
| **Nothing is deleted on a schedule.** Exact GPS and media stay until someone removes them.                                                                    | The longer it is kept, the more a leak exposes                                                                                                                                                                                                   | Agree a retention period, then delete or blur automatically                             |
| **No backups or monitoring.**                                                                                                                                 | If the server's disk is deleted or corrupted, the database is gone, including the custody log                                                                                                                                                    | Nightly encrypted backup, stored elsewhere                                              |

## What we store

| Data                                | Stored?        | Details                                                                                                               |
| ----------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------- |
| Observer's name and contact details | Sealed only    | Encrypted before reaching us. The server has no key that opens them                                                   |
| Code name and its signature         | Yes            | Needed to prove offline that the report came from an accredited observer                                              |
| Report                              | Yes            | Photo or video, typed note, polling unit, type, times, exact GPS, motion readings and the phone's public key          |
| Refused reports                     | Reason only    | Plus the time and a hash of the code name. Uploaded files aren't cleaned up yet                                       |
| IP address and browser details      | Not by the app | It doesn't read or store them. See "Networks" below                                                                   |
| Voter questions                     | No             | With AI on, up to 500 recent AI requests and replies stay in the server's memory until it restarts                    |
| Voter claims                        | Yes            | Links, emails, phone and ID numbers are removed first. Names can't be caught reliably, so analysts can delete a claim |
| Staff accounts                      | Yes            | Name, email, hashed password and authenticator secret                                                                 |

There are no analytics, adverts, or scripts and fonts from other companies.

## Who can see what

| Role                  | Incidents                | Exact GPS and media          | Also                                              |
| --------------------- | ------------------------ | ---------------------------- | ------------------------------------------------- |
| Volunteer             | Yes                      | No, but see the distance gap |                                                   |
| Vetted analyst        | Yes                      | Yes, logged                  | Reviews incidents and voter claims                |
| Legal officer         | Only those sent to legal | Yes, logged                  | Reviews; builds and signs evidence packs          |
| Accreditation officer | Yes                      | No                           | Enrols observers                                  |
| Admin                 | Yes                      | No                           | Manages staff and webhooks; reads the custody log |

The server applies these rules, not just the screen. Code names are never shown on the dashboard. They are in evidence packs, along with exact GPS, so **treat a pack as sensitive.**

Webhooks send only ward, polling unit, type, outcome, times, witness count and the duress flag.

## How observers are protected

- **Blind signatures.** The server signs a code name without seeing it, so its records don't connect the name to the person.
- **Split key.** Opening an identity takes two of three keyholders, using a command-line tool that writes to the custody log. The CSO should give at least one key to someone outside it.
- **Encrypted phone storage.** Reports waiting to send are encrypted with AES-256, unlocked by a PIN. The evidence is deleted from the phone once the server confirms it.
- **Neutral appearance.** The app installs as "Notes".

**What still could identify someone**

- **The footage.** A voice, a reflection or the camera angle can give a person away. We don't blur or change it, because that would break the evidence.
- **Timing.** The server knows when each enrolment code was used. Few observers in a ward, or a report sent straight after enrolment, narrows it down.
- **A seized phone.** A 4 to 8 digit PIN can be guessed by someone who copies the phone's storage. Use 8 digits.
- **Networks.** The phone company, Azure and our web server all see the phone's IP address. We haven't turned on access logs, but haven't checked whether the web server's error messages include addresses.

## How evidence is protected

- **On the phone:** every 2-second piece is fingerprinted, and the result is signed with a key the browser won't export.
- **On arrival:** signatures are checked, and stored files are compared with what the phone signed.
- **Custody log:** views of exact locations and media, evidence packs, staff account changes and identity openings are recorded. Each entry includes the hash of the one before, and the database refuses edits and deletions. Reviews are kept separately, not in this log.
- **Limit:** someone with full control of the server could remove that protection and rebuild the whole log. Saving its latest hash somewhere outside the server would expose this. We don't do that yet.

## How the service is protected

| Area          | In place                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staff sign-in | Password (Argon2id) and authenticator code. Five failures lock an email for 15 minutes. Sessions end after 1 idle hour or 12 hours. Disabled accounts lose access at once |
| Web           | HTTPS only, a strict content policy, and checks against requests forged by other sites                                                                                    |
| Files         | Private storage. Upload links can't read and last 30 minutes; media viewing links last 5                                                                                  |
| Signing keys  | Encrypted in the database with a key kept on the server                                                                                                                   |
| Logs          | Names, locations, code names and passwords are blanked out                                                                                                                |
| Server        | SSH is closed. Deploys go through Azure                                                                                                                                   |

**Weak points:** the database, web app and signing-key secret share one server, so whoever takes it over gets everything except identities already sealed. They could also create code names that look accredited, and change the enrolment page to catch new names. Authenticator secrets aren't separately encrypted. No outside security test has been done.

## AI providers

**No AI is switched on in the live site, so nothing goes to an AI company.** If the team turns it on:

| Feature          | What is sent                                                                              | Never sent                           |
| ---------------- | ----------------------------------------------------------------------------------------- | ------------------------------------ |
| Incident summary | Polling unit name, types, times, counts, check results, distances                         | Code names, GPS points, media, notes |
| Report type hint | Typed note, transcript, chosen type; still frames with Azure if supplied (none are today) | Code names, GPS points               |
| Speech to text   | **The whole video, or the voice note**                                                    | Code names, GPS points               |
| Voter answers    | The question or claim, after links and numbers are removed                                | Anything about who sent it           |

Speech to text carries the most risk, because it sends an observer's recording to Groq. Keep it off unless the CSO has agreed to it. Observers can also type names into notes.

## The law

This is our understanding, not legal advice.

- **Nigeria Data Protection Act 2023.** The CSO running Meridian decides how the data is used, which makes it the data controller. We are the processor. Before real use it needs a lawful basis, an impact assessment, a retention period and agreements with its suppliers. None of these exist yet.
- **Evidence Act 2011, Section 84.** Meridian drafts a certificate for a responsible officer to complete. A lawyer must check the wording, including against the 2023 amendment. We don't claim a court will accept the evidence.
