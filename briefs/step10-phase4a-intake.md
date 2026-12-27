# Step 10 · Phase 4a — Invite and intake

Written 27 Dec 2026 in chat. Status: **ready to run** once this PR is merged.

## Repo

`Coach-PTapp` only. No client repo is touched, so **no `app.jsx` lock**. Start
from `main` after this brief's PR is merged. Coach is `0.14.0` there; this work
makes it **`0.15.0`**.

## 0. Goal in one paragraph

John invites a new client in Coach and sends them a link himself. The client
opens `coach.yellowg.fi/intake.html`, signs in with an emailed code, gives
consent C1, answers the questions and sends them. John reads the answers in
Coach and copies what matters into the programme. Publishing the programme
deletes the answers (the database does that, not the app).

**Why a separate page:** every client app is its own repo, so a new client has
no app yet when they answer.

## 1. Already done in chat — use, do not redo

- **Questions and rules: `src/core/intake-questions.js`** (tested by
  `verify-intake.mjs`). Texts are approved; do not reword. Use
  `visibleSections`, `problems`, `cleanAnswers`, `reviewRows`,
  `INTAKE_VERSION`.
- **Database: `briefs/data/step10-phase4/intakes-schema.sql`.** Live since
  27 Dec 2026. Its header states the rules. Table `public.intakes`, one
  row per client: `client_id, coach_id, opened_at, submitted_at, closed_at,
  close_reason ('programme' | 'withdrawn' | 'coach'), questions_version,
  language, answers`. Read with `select`; the client sees their own row, the
  coach sees a client's row while sharing is on. **No direct writes.** Calls:

  | rpc | Who | Does |
  |---|---|---|
  | `submit_intake(p_answers, p_version, p_language)` | client | stores or replaces the answers, returns the time; refuses without active C1 or without an open intake |
  | `open_intake(p_client)` | coach | opens an intake for an existing client, or reopens a closed one; leaves an open one alone |
  | `close_intake(p_client)` | coach | deletes the answers without publishing |
  | `give_consent`, `withdraw_consent` | client | exist since Phase 3 |

  Triggers: a programme published by the coach closes a **submitted** intake;
  withdrawing C1 closes it too. An intake not yet submitted stays open when a
  programme is published.
- **Server function `client-invite`** (`supabase/functions/client-invite/`,
  tested by `test-client-invite.mjs`). Live since 27 Dec 2026. Called with
  `client.functions.invoke("client-invite", { body: { email, name } })`.
  Success: `{ ok, client_id, name, email, intake_url }`. Failure: a non-2xx
  answer with `{ error }` in the body — with supabase-js that body is in
  `error.context`, so read it (`await error.context.json()`) and show that text.

**Never touch Supabase** (README).

## 2. Decisions in force

- Order A, invite first; separate page on `coach.yellowg.fi` (John, 27 Dec).
- No answers leave the phone before C1 is given and **Send** is pressed. The
  coach never sees a half-finished form.
- Answers are deleted when the programme is published, when C1 is withdrawn,
  or when the coach deletes them.
- C2 (wearables) is **not** asked here; the client app asks when they connect.
- No real client details anywhere in the repo. Made-up answers in tests.

## 3. Scope

### A — The intake page

New `intake.html` (copy the head of `index.html`: fonts, icons, theme colour,
`noindex`), `src/intake-entry.jsx`, `src/intake.jsx`, and
`src/core/intake-client.js` for its Supabase calls. Bundle to `intake.js`;
extend the `build` script. It uses the shared `styles.css` and the tokens in
`config.jsx`. **Phone first**: one column, 16 px inputs (smaller ones make
iPhones zoom), large tap targets.

1. **Own session.** Create its Supabase client with `storageKey:
   "ptAppIntake_auth"`. Coach lives on the same address with
   `ptAppCoach_auth`; sharing the key would sign John out of Coach, or show him
   as the client. This is the easiest thing to get wrong here — test it.
2. **Language** FI / EN switch on every screen, default from
   `navigator.language` (`fi*` → fi).
3. **Sign in:** email → "Send code" → 6-digit code. Same calls as the client
   apps' `sendMagicLink` / `verifyCode` (`shouldCreateUser: false`,
   `verifyOtp` type `email`, `emailRedirectTo` this page). An unknown address
   gets: "Tätä osoitetta ei ole kutsuttu. Tarkista osoite tai kysy Juhalta." /
   "This address has not been invited. Check it, or ask Juha."
4. **What the signed-in person sees**, from their own `intakes` row:
   - read failed → "could not load" with Retry; **never** an empty form;
   - no row → "Sinulle ei ole avointa alkukartoitusta." / "You have no open
     intake.";
   - closed → "Kiitos, ohjelmasi on tekeillä tai valmis. Vastauksesi on
     poistettu." / "Thank you. Your programme is being made or is ready. Your
     answers have been deleted.";
   - open, no current C1 → consent screen; then the form;
   - open, submitted → the "sent" view with **Edit answers**.
5. **Consent screen:** `CONSENT_TEXTS.C1` from `consent.js` verbatim, link to
   `NOTICE_URL`, unticked box, Continue → `give_consent("C1", CONSENT_VERSION,
   lang)`. `consentState` decides "current". Not ticking means no form.
6. **Form:** one section per step (5 steps), progress shown, Back / Next.
   - Render from `visibleSections(answers)`; conditional questions appear as
     the answers change.
   - `choice` and `multi` as tappable chips with real radio / checkbox
     semantics; every input has a label. Section notes and question hints shown.
   - Next is blocked by that step's `problems()`, shown next to the field.
   - Draft kept in `localStorage` (`ptAppIntake_draft_<user id>`), wrapped in
     try/catch, so a closed tab loses nothing. Removed on send, sign-out and
     withdrawal.
   - Last step: **Send** → `submit_intake(cleanAnswers(answers),
     INTAKE_VERSION, lang)`. Keep the draft until the server has answered. On
     failure keep everything and say so.
7. **Sent view:** "Kiitos! Vastauksesi on lähetetty Juhalle. Voit muuttaa niitä,
   kunnes ohjelmasi on valmis." / "Thank you! Your answers have been sent to
   Juha. You can change them until your programme is ready." Edit loads the
   stored answers.
8. **Footer** when signed in: privacy notice, Sign out, and — once C1 is given —
   **Withdraw consent**, with a confirm:
   - FI: "Suostumuksen peruuttaminen päättää valmennuksen. Vastauksesi
     poistetaan heti, Juha menettää pääsyn tietoihisi ja sinut kirjataan ulos."
   - EN: "Withdrawing consent ends coaching. Your answers are deleted at once,
     Juha loses access to your data, and you are signed out."
   - → `withdraw_consent("C1")` → remove the draft → sign out.

### B — Coach

1. **Load** `intakes` in `loadAll` as a tenth query, same rule as the others (no
   user filter). A failed read degrades like consents do: an error on the card,
   never a blank dashboard. Leave `answers` out of anything written to storage
   or the console.
2. **Invite a client:** a button at the end of the client list → first name +
   email → `client-invite`. On success show the message below with a **Copy**
   button, and reload. Show the function's own error text on failure. Disable
   the button while it runs, so a double tap cannot send two.

   > Hei {name}! Tässä linkki alkukartoitukseen: {intake_url}
   > Kirjaudu sähköpostiosoitteella {email}, niin saat koodin sähköpostiisi.
   > Vastaaminen vie noin 10 minuuttia. – Juha

   > Hi {name}! Here is the link to your intake: {intake_url}
   > Sign in with {email} and you will get a code by email.
   > It takes about 10 minutes. – Juha

3. **Intake card** on the client's Overview, near Consents. Not on John's own
   entry, and not while sharing is paused.
   - never opened, or closed → state and date, and **Ask for an intake**
     (`open_intake`);
   - open → "Waiting for answers since {date}", and the copy-message button if
     the email is known from this session's invite;
   - submitted → "Answers received {date}", expandable: `reviewRows(answers,
     "en")` grouped by section, each with its `use` as a small label.
     Unanswered shown as "—". Client-written text is rendered as text, never as
     HTML. **Delete answers** (`close_intake`) behind a confirm.
4. **Publishing warning**, in both the editor's publish panel and the
   Versions-tab Publisher: while this client's intake is submitted and open,
   show "Publishing deletes {name}'s intake answers. Copy the injury and health
   details that matter into the programme first." with a tick box "I have copied
   what matters". Publish stays disabled until it is ticked.
5. A new client has no programme and no logs. Open every tab for such a person
   and fix anything that breaks. The editor's "no programme version at all"
   message stays (that is Phase 4b).

### C — Privacy notice (`privacy.html`)

Change only these, and set the "last updated" date to the build date. The
consent texts do not change, so `CONSENT_VERSION` stays.

- §3, after the intake answers' bracket text "vammat ja terveysrajoitteet" /
  "injuries and health limitations", inside the brackets: FI "sekä pituus,
  paino, syntymävuosi ja sukupuoli, jos haluat ravintotavoitteet"; EN "and
  height, weight, year of birth and sex if you want nutrition targets".
- §5, add at the end. FI: "Jos sinulla ei ole vielä sovellusta, voit peruuttaa
  suostumuksen C1 alkukartoitussivulla." EN: "If you do not have the app yet,
  you can withdraw C1 on the intake page."
- §9, after the intake sentence. FI: "Ne poistetaan heti myös, jos peruutat
  suostumuksen C1." EN: "They are also deleted at once if you withdraw C1."

### D — Version and gates

1. `COACH_VERSION` `0.15.0`; both `?v=` in `index.html` and those in
   `intake.html`. Extend `verify-cachebust.mjs` to check `intake.html`
   (`intake.js` and `styles.css`).
2. New `verify-intake-page.mjs`, in the simulated-browser style of
   `verify-browser.mjs`, against a fake Supabase client. At least:
   - signed out → sign-in; no row / closed / failed read → their own messages,
     never the form;
   - no C1 → consent screen; `submit_intake` is not called before C1 and Send;
   - Next blocked by a missing required answer;
   - Send passes `cleanAnswers` output and removes the draft; a failed Send
     keeps the draft and the form;
   - the page's client uses `ptAppIntake_auth`, and Coach's key is untouched;
   - withdraw calls the rpc, removes the draft and signs out.
3. Coach checks (in a new or existing `verify-*.mjs`): intake read failing does
   not blank the dashboard; Publish disabled until the box is ticked, and
   unaffected for a client without a submitted intake; a client with no
   programme renders on every tab; an answer containing `<b>` shows as text.

## 4. Out of scope

- **Phase 4b:** starting a new client's first programme in the editor. Until
  then the first programme goes in through the Versions tab, as Ville's did.
- Creating the client's app repo (manual until Step 12 or the native app).
- Client repos, `consent.js`, `intake-questions.js`, `supabase/functions/`,
  the SQL, `terms.html`, C2, C3.

## 5. Gates

Every `test-*.mjs` and `verify*.mjs` in the repo root, `verify-render.mjs` as
its header says, then `npm run build`. All must end `0 failed`. Run the browser
gates one at a time: they use fixed waits and fail under load.

Report: screenshots of the page at 390 px (sign-in, consent, one form step,
sent) and of the Coach card, with made-up answers.

## 6. Order of deployment

1. `intakes-schema.sql` run in the **PT app** project — **done 27 Dec**.
2. John adds `https://coach.yellowg.fi/intake.html` under Supabase →
   Authentication → URL Configuration → Redirect URLs.
3. `client-invite` deployed — **done 27 Dec** (version 1).
4. John merges the Coach PR.
5. Chat and John do one live run with a test address of John's: invite, code,
   consent, send, review, delete. Then the test account is removed.

Step 5 is not optional: the tests use a fake database and cannot see table
permissions. That is how connecting Oura broke unnoticed on 29 Nov.

## 7. Stop rules (beyond the README)

- Anything that would put answers in the repo, the console, the URL or Coach's
  storage → stop and report.
- Any path where answers are sent before C1 → stop and report.
