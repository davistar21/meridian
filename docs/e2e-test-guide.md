# Meridian: end-to-end test guide (dev)

A hands-on walk through everything built so far, in one story: an observer is
accredited, reports from the field (online, offline and under duress), an analyst
reviews, a legal officer builds and signs an evidence pack, and anyone can verify
that pack, including a tampered copy that must fail.

Allow about 60–75 minutes for the whole thing. Each part ends with **Pass if…**
so you can tick it off. Write down anything that doesn't match, with the step number.

---

## 0. Before you start

### 0.1 Start everything

From `ai4elections/meridian`, in PowerShell:

1. Start Docker Desktop and wait until it says it's running.
2. Start the database and blob storage:

   ```powershell
   docker compose -f infra/compose.yaml up -d
   ```

3. Give yourself a clean, known starting point. This **wipes** the dev database
   and reseeds the six demo incidents, so any test reports you made before are lost:

   ```powershell
   pnpm db:reset
   ```

4. Start the web app (leave this terminal open):

   ```powershell
   pnpm dev:web
   ```

5. Optional: start the analysis worker in a second terminal. It needs Python and `uv`.
   Without it, everything below still works, but automated checks on **new** reports
   won't finish (the seeded reports already have theirs).

   ```powershell
   pnpm dev:worker
   ```

Open <http://localhost:3000/about>. The first load can take 20–60 seconds while
Next.js compiles; later pages are faster.

`apps/web/.env.local` must have `GROQ_API_KEY` set for "Draft a brief" (part 6.4).
It's already set on your machine. Don't paste it anywhere.

### 0.2 Windows to open

Use **Chrome**. You need two windows side by side:

| Window          | What it is                                   | Why                                                                                                                                 |
| --------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **A: Staff**    | A normal Chrome window                       | Situation room. You'll switch between staff roles in it.                                                                            |
| **B: Observer** | A Chrome **Incognito** window (Ctrl+Shift+N) | The observer's phone. Incognito keeps the phone's sealed data apart from yours, and closing the window resets the phone completely. |

In window B, open DevTools (F12), click the **device toolbar** icon (Ctrl+Shift+M)
and pick a phone size (e.g. iPhone 12 Pro, 390 × 844). Keep DevTools open: you'll
use its **Network → Offline** switch and **Sensors** panel later.

Claude's in-app browser isn't needed. A real phone won't work in dev, because the
camera only runs on `localhost` or HTTPS.

### 0.3 Switching staff roles (window A)

Go to <http://localhost:3000/sign-in>. Under the sign-in form is a purple
**Development: sign in as** panel. Click a name to become that person, then
open <http://localhost:3000/dashboard>.

| Who              | Role                  | Can do                                                      |
| ---------------- | --------------------- | ----------------------------------------------------------- |
| Folasade Adeyemi | admin                 | Staff accounts, access log                                  |
| Chinedu Okafor   | accreditation officer | Register and deploy observers                               |
| Aisha Bello      | vetted analyst        | Review incidents, see exact locations, draft briefs         |
| Ifeoma Nwosu     | volunteer             | Watch the queue, ward-level locations only                  |
| Kehinde Olawale  | legal                 | Review incidents, build and sign evidence packs, access log |

To switch, go back to `/sign-in` and click another name. The real email, password
and code form is checked in part 1, but no seeded account has a password, so
always sign in through the dev panel.

---

## 1. Public pages (window A, signed out or in)

1.1 <http://localhost:3000/about>: one centred column, big serif title, blue tagline
underneath, four sections.
1.2 <http://localhost:3000/privacy>: same layout.
1.3 <http://localhost:3000/this-does-not-exist>: a Meridian 404 with the logo, a big
"404", **Verify an evidence pack** and **Staff sign in** buttons. Both buttons work.
1.4 <http://localhost:3000/sign-in>, click **Sign in** with everything empty: each
field shows its own error.
1.5 Fill in `someone@example.com`, any password and a 6-digit code like `123456`,
then **Sign in**: one red banner says _"Email, password or code is wrong."_ It must
not say which of the three was wrong.

**Pass if:** all five behave as described and nothing shows a raw framework error.

---

## 2. Accreditation: three ways to enrol (window A)

2.1 Sign in as **Chinedu Okafor** (accreditation officer) and open **Observers** in
the sidebar. There are three tabs: **One observer**, **Group session** and
**Import a roster**. Above the form, three numbered steps: Register, Deploy,
Enrolment code.

### 2A. One observer, several wards

2.2 Click **Seal and register** with empty fields: each field shows an error.
2.3 Fill in made-up details: `Test Observer`, `08000000009`, `Test Group`. Click
**Seal and register**. The form shrinks to **Observer registered** with an escrow
record ID, and step 1 gets a tick.

- If it says the custodian keys aren't set up, run
  `pnpm --filter @meridian/web db:demo-custodians` and try again.

2.4 **Deploy to wards**: pick a State and an LGA. A list of that LGA's wards appears
with checkboxes and a "0 of 12 chosen" count. Tick **two** wards and note their
names. Leave the election day as it is. Click **Issue enrolment code**.
2.5 The code card shows both ward names, one QR code, an **Expires in mm:ss**
countdown, and the typed code: two code-and-key pairs separated by spaces.
2.6 Click **Copy**. The button says **Copied**. Don't click **Next observer** yet.

**Pass if:** one QR code covers both wards and the timer counts down.

### 2B. Group session (do this after part 3, with a fresh phone)

2.7 **Group session** tab: pick a ward, set **Most people** to `0` → **Open session**
→ an error asks for 1 to 500. Set it to `5`, leave **Open for** at 1 hour, and open
the session.
2.8 The screen shows a QR code, a bar counting down to the next code ("Changes in
…s"), and the typed form: an 8-character handle and a code like `7KD-Q2M`. Watch
it for a minute: the code changes.
2.9 On a fresh phone (close window B and open a new Incognito window), set up
PINs, then type the handle and current code under **Or type what's under the
code** → **Join**. The phone asks for **Your details** and says it's joining that
ward. Fill them in → **Send to the officer**. The phone shows a large 4-digit number.
2.10 In window A, **Waiting for approval** lists that number, and only the number.
Click **Approve**. Within a few seconds the phone reaches its home screen, and the
officer's list moves the number to **Decided: Enrolled**.
2.11 Try a code from two minutes ago on another fresh phone: it's refused with
"That code has changed."
2.12 **Close session** → a dialog asks you to confirm → **Close session**. The QR
code is replaced by a note that the session is closed.

**Pass if:** only approved people get in, and the officer never sees a name.

### 2C. Roster import

2.13 Make a file `roster.csv` with these lines:

```
Full Name,Phone,Organisation,LGA
Test Person A,08000000011,Test Group,North
"Test, Person B",08000000012,,South
No Phone Person,,Test Group,
```

2.14 **Import a roster** → **Choose CSV file** → pick it. It says 3 rows, warns that
line 4 will be skipped, and previews the rows. Click **Seal and register 2**.
2.15 It says 2 observers registered. Click **Download roster with escrow records**.
Open the downloaded file: same headers and rows, plus an `escrow_record` column
filled for the first two rows.
2.16 **One observer** tab → **Choose from a roster file** → pick the downloaded
file. Search for "Person B" and click **Deploy**: you go straight to step 2.

**Pass if:** the downloaded file keeps your columns, and the desk finds people in it
without anything being uploaded.

---

## 3. The observer joins (window B, phone size)

3.1 Open <http://localhost:3000/capture>. You'll see **Before you start**, with three
cards, each with an icon (camera, person with a cross, padlock), and a language
picker at the top.
3.2 Optional: switch the language to Naijá (Pidgin) and check the text changes, then
switch back to English.
3.3 **Set up PINs**. Test the errors first: PIN `2468`, again `2460`, safety PIN `2468`
→ **Save PINs** should complain that the PINs don't match and the safety PIN
is the same as the PIN.
3.4 Now use: PIN **`2468`**, again **`2468`**, safety PIN **`1357`** → **Save PINs**.
3.5 **Join your ward**. Type `NOT-A-REAL-CODE` → **Join** → an error says the code
may be used or expired.
3.6 Paste the code you copied in 2.6 into **Or type what's under the code** → **Join**. You land on the home screen:
"Notes", "Election day · {date}", **Record video** / **Take photo**, and
**Outbox: No reports yet.**
3.7 Back in window A, the code was single-use. Click **Next observer** to clear the
desk.

**Pass if:** the bad code is refused, the real one works once, and you reach the home screen.

---

## 4. The observer reports (window B)

### 4.1 Set the phone's location

Your real location may be far from the demo map. In DevTools, open **⋮ → More
tools → Sensors**. Under **Location**, choose **Other…** and enter latitude
`6.5`, longitude `3.35`. When Chrome asks to share your location, click **Allow**.
Allow the camera too.

If you refuse location, everything still works, but no place is pre-selected and
you'll choose from the full list.

### 4.2 A photo report, online

1. **Take photo**. The camera opens: picture full-screen, a **round white shutter**
   in the middle, **Cancel** to its left.
2. Press the shutter. You arrive at **What happened?**.
3. **Where** shows one place with a radio already chosen, labelled **Nearest**, and
   a **Change** button. Click **Change**: a search box and the full list of places
   in your ward appear. Pick any place and note its name.
4. **What you saw** is a two-column grid of tiles. Don't pick one yet.
5. The bottom bar (**Discard** / **Seal and send**) stays put while you scroll.
   Press **Seal and send** with no type chosen: a red line right above the buttons
   says _"Choose what you saw."_
6. Pick **Vote buying**, type a short note (no names), **Seal and send**.
7. Home: the Outbox row shows a camera icon, **Vote buying**, the place name and
   time, and a badge that goes from **Waiting** (grey) to **Sent** (green).

### 4.3 A report while offline

1. DevTools → **Network** tab → throttling dropdown → **Offline**.
2. Home shows **one** banner: no signal, reports are safe on this phone.
3. **Take photo** → shutter → pick **Ballot snatching** → **Seal and send**.
4. The new row says **Waiting** and stays that way. The places list still loaded
   offline, because the phone keeps the ward's places sealed.
5. Switch Network back to **No throttling** (online). Within a few seconds the row
   turns **Sent**, or press **Send now**.

### 4.4 Video

1. **Record video**. The shutter shows a **red square**, and a "Recording · n
   sealed" chip sits at the top right.
2. Record for at least 4 seconds, stop, choose any type, send. Check it reaches **Sent**.

### 4.5 Lock, wrong PIN, and the safety PIN

1. Go **Offline** again, make one more photo report (any type) so something is
   **Waiting**, and leave it waiting.
2. Tap **Lock** (top right). The lock screen just says **Notes** with a plain
   notebook icon and **Enter PIN**. This is the disguise, so there's no Meridian
   name on it.
3. Enter `0000` → **Open**: _Wrong PIN._
4. Go back **online**, then enter the **safety PIN `1357`** → **Open**: a
   **calculator** appears. It must look like nothing else is going on.
5. In window A (any analyst role, part 6), the waiting report should arrive within
   a minute or so, marked **Duress**. The safety PIN keeps sending in the background.
   A red **safety alert** naming the ward should also appear above the queue within
   15 seconds. **Mark as handled** (vetted analyst or admin) clears it.
6. Reload window B and open it with the real PIN `2468`: you're back on home, and
   the outbox shows everything sent.

**Pass if:** every report reaches **Sent**, the offline one waits and then sends,
`0000` is refused, and `1357` shows only a calculator while the waiting report
still arrives and the safety alert appears.

> Not built: making a _new_ report while in the calculator. The queue also
> has a red **duress** incident from the seed data.

---

## 5. Access control: who can't do what (window A)

5.1 As **Aisha Bello**, open <http://localhost:3000/dashboard/users>:
you get a "no access" page, not the staff list.
5.2 As **Ifeoma Nwosu**, open any incident: you see ward-level location only, no
brief, and _"Only vetted analysts and legal staff can review incidents."_ instead of
the review form.
5.3 As **Chinedu Okafor**, the sidebar has **Observers** but not
**Staff** or **Access log**.

**Pass if:** each role sees only what the table in 0.3 says.

---

## 6. Situation room: queue, map, review, brief (window A, Aisha Bello)

### 6.1 Queue (<http://localhost:3000/dashboard>)

1. At the top is a strip of four counts: **Needs review**, **Duress**,
   **Multi-witness**, **For legal**, each with a big number.
2. Click **Duress**: only duress incidents show (the seeded one and the one from 4.5),
   with a red left edge and a pink tint. Click it again to clear the filter.
3. Your reports from part 4 are there: a **Vote buying** and a **Ballot snatching**
   incident at the place(s) you chose, marked **Needs review** (a dot plus text,
   not a badge).
4. Place names are dark and readable, and each place has its own name.

### 6.2 Map (sidebar → **Map**)

1. The 3D view is framed around the places: columns fill the view, not a corner
   of empty floor. Drag to turn it, scroll to zoom.
2. A legend sits **on** the map (top left): Duress, Needs review, Reviewed.
3. Hover a column: a dark label shows the place and counts. Click it: you go to
   that incident.
4. The **Places** list on the right has the same places, with links.

### 6.3 Review your own report

Open your **Vote buying** incident.

1. The media is large, with an exact-location note under the header (analysts only).
2. The review panel on the right is made of tiles: **Credible?** (Yes / No side
   by side, under **Is this credible?**), the type, and **What happens now?** (Escalate / Publish / Legal /
   Record / Dismiss).
3. Click **Save review** with nothing chosen: errors appear on the missing questions.
4. Choose **Yes**, keep the type, choose **Legal**, **Save review**. The incident
   now counts under **For legal** in the queue.

### 6.4 Brief (needs `GROQ_API_KEY` or the `AZURE_OPENAI_*` settings; the live site uses Azure)

On the busiest seeded incident (most reports), click **Draft a brief**. Within
about 30 seconds a draft appears in **Assistant's brief**, with a note that it was drafted by a model,
can be wrong, and every point must be checked.
**Draft again** gives a new one.

### 6.5 "New reports since review"

1. In window B, make another **Vote buying** report at the **same place** as in 4.2.
2. Reload the reviewed incident in window A: a strong blue banner says _"1 new reports
   since the last review. Look again."_, and the incident is back under **Needs review**.

**Pass if:** the counts filter correctly, your reports show up, the review saves,
and a new report after a review is flagged.

---

## 7. Evidence pack: build, sign, download (window A, Kehinde Olawale)

1. Open the incident you sent to **Legal** in 6.3.
2. **Evidence pack** panel → **Build evidence pack**. A "Building…" note shows,
   then the pack's **SHA-256** and **Download pack (.zip)**.
3. Download it and keep it as `pack.zip` (e.g. in Downloads).
4. **Certificate**: click **Sign certificate** with nothing filled in → three errors
   (name, position, attest box). Fill in a made-up name and position, tick the box,
   sign → _"Signed by …"_.
5. As **Aisha Bello**, the same panel says only the legal role can build packs.

**Pass if:** the pack builds and downloads, and signing needs all three fields.

---

## 8. Verify the pack, then break it (window A or any browser)

### 8.1 The genuine pack

1. <http://localhost:3000/verify> → **Choose a pack (.zip)** → your `pack.zip`.
2. A **green bordered box with a large tick**: _"Pack verified: every check passed."_
3. Below: the file's SHA-256. It should match the one shown in 7.2. Then a list of
   checks (files, each report, the custody log), all ticked.
4. Your browser doesn't upload anything: in DevTools → Network, no request
   carries the zip.

### 8.2 A tampered copy

Make a copy with **one byte** of one photo changed. In PowerShell, set the path to
your download and paste:

```powershell
$pack = "$env:USERPROFILE\Downloads\pack.zip"
$bad  = "$env:USERPROFILE\Downloads\pack-tampered.zip"
Copy-Item $pack $bad -Force
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($bad, 'Update')
$entry = $zip.Entries | Where-Object { $_.FullName -like 'reports/*/media.*' } | Select-Object -First 1
$stream = $entry.Open(); $stream.Seek(200, 'Begin') | Out-Null; $byte = $stream.ReadByte()
$stream.Seek(200, 'Begin') | Out-Null; $stream.WriteByte(($byte + 1) % 256); $stream.Close(); $zip.Dispose()
"Changed one byte in $($entry.FullName)"
```

Verify `pack-tampered.zip`: a **red bordered box with a large cross**: _"Pack
failed: n check(s) didn't pass."_ The failing rows come first, in red, and name
the changed file.

### 8.3 Offline command-line verifier (optional)

```powershell
pnpm --filter @meridian/verifier verify "$env:USERPROFILE\Downloads\pack.zip"
```

```powershell
pnpm --filter @meridian/verifier verify "$env:USERPROFILE\Downloads\pack-tampered.zip"
```

The first ends `RESULT: PASSED`. The second ends `RESULT: FAILED`, which pnpm
reports as a failed run.

**Pass if:** the genuine pack passes, and changing one byte fails, both in the browser and on the command line.

---

## 9. Admin (window A, Folasade Adeyemi)

1. **Staff** page: click **Create account** empty → field errors. Then create
   `Test Analyst`, any `@meridian.test` email, role analyst → it appears in the list
   with a one-time setup QR.
2. On that new account click **Disable**: the confirm dialog's **Disable** button
   is **red**. Confirm; the account shows as disabled. **Enable** it again.
3. **Access log**: entries for what you did today (views of exact locations, the
   pack build and download, the account change), newest first, 50 at a time with
   **Load more**. The **Action** filter narrows the list. A banner says whether
   the log's hash chain is intact.
4. Error state: DevTools → Network → right-click any `access-log` request → **Block
   request URL**, reload. Only a red _"Couldn't load the access log"_ banner,
   with no grey loading rows under it. Unblock afterwards (Network request
   blocking panel → untick).

**Pass if:** Disable is red, the log records your actions, and a failed load shows only the error.

---

## 10. Reset when you're done

- Observer: close the Incognito window. That phone is gone.
- Database: `pnpm db:reset` puts the six demo incidents back and removes your test data.

## What to send back

For each part: ✅ or ❌. For each ❌, send the step number, what you expected, what
happened, and a screenshot. Anything that _works_ but feels wrong (wording,
spacing, slowness) is worth a line too.
