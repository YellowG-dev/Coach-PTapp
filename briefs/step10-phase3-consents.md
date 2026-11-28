# Step 10 · Phase 3 — Consents and privacy notice

Written 28 Nov 2026 in chat, from the Phase 0 data-protection draft (7 Oct) and
John's decisions of 14 Nov. Status: **ready to run**.

Takes the **`app.jsx` lock** (all four client repos). Verified free 28 Nov: no
unmerged client branch touches `src/app.jsx`.

## Repos

All five: `Henna-PTapp`, `Joonatan-PTapp`, `Ville-PTapp`, `Juha-PTapp`,
`Coach-PTapp`. Clone with the full fetch refspec.

Starting point, verified 28 Nov 2026 on fresh clones:

| Repo | `main` | Version |
|---|---|---|
| Henna | `b40711e` | 5.10.1-beta1 |
| Joonatan | `d49789c` | 5.10.1-beta1 |
| Ville | `7943c7c` | 5.10.1-beta1 |
| Juha | `327445a` | 5.10.1-beta1 |
| Coach | this brief's commit (on `ea1f424`) | 0.13.1 |

Shared md5 at the start: `app.jsx` `de265b67`, `sync.js` `be0d5d82`,
`supabase.js` `5056646a`, `wearables.js` `58fcfb08`, `categories.jsx`
`47a9ce53` (4 clients); `program-schema.js` `525e1bfe`, `cardio.js` `b2bf0cfd`
(all 5); `engine.js` `5100de66` (4 clients) vs `019bfb83` (Coach).

## 0. Goal in one paragraph

A signed-in user's data reaches the cloud only after they have given explicit
consent C1 on the current text. Every signed-in user — the four existing ones
included — sees a consent screen once, ticks C1 (required) and, if they use a
wearable, C2 (optional). Consents can be withdrawn in Settings, with the
effects decided in Phase 0. The coach sees each client's consent state and can
record the coaching end date. The public privacy notice is rewritten to match.

## 1. Already done in chat — do not redo, do not touch

- **Database schema** (`briefs/data/step10-phase3/consents-schema.sql`): John
  runs it **before** merging this work. A rolled-back dry run on the live
  database passed 28 Nov. It creates:
  - `public.consents` (`id`, `user_id`, `code` C1/C2/C3, `text_version`,
    `language` fi/en, `given_at`, `ended_at`, `end_reason`
    withdrawn/superseded). One active row (`ended_at is null`) per user and
    code. Select policy: own rows, or rows of a client linked to you in
    `coach_links` (sharing on or off). **No insert/update/delete for clients.**
  - `give_consent(p_code text, p_version text, p_language text)` → the
    `consents` row. C1 and C2 only. C2 needs an active C1. Same version again
    returns the existing row; a new version ends the old row as `superseded`.
  - `withdraw_consent(p_code text)` → `jsonb` summary.
    - `C2`: ends the C2 row; deletes the user's `wearable_tokens`,
      `wearable_connections`, `wearable_days`, `wearable_workouts`.
    - `C1`: ends C1, runs the C2 withdrawal, sets `sharing_enabled = false` and
      `coach_links.ended_at = coalesce(ended_at, today)` for the user.
  - `coach_links.ended_at date` and `set_coaching_end(p_client uuid, p_end
    date)` (coach only; `p_end` null clears it).
- **Never touch Supabase** (README). The apps call the functions above with
  `supabase.rpc(...)` and read `consents` with `select`.

## 2. Decisions in force (John)

- P1–P8 of Phase 0 (7 Oct). Controller **Juha Elo**, contact
  **juha@yellowg.fi**; no postal address on the page.
- 14 Nov: **block until answered** — a signed-in user without a current C1
  sees the consent screen; declining C1 means the app continues **signed out,
  local only**. Live **as soon as built** on the draft texts below. Notice at
  **coach.yellowg.fi** (the existing `privacy.html`, same URL).
- Retention (Phase 0 P3, supersedes the 24 Sep page): intake answers deleted
  once the programme is built (after injury and health details are copied
  into it); other data deleted **6 months** after coaching ends, or earlier on
  request; wearable data deleted at once when C2 is withdrawn.
- C3 (AI drafting) is **not** collected until Step 11.
- No client health details anywhere in a repo — code, comments, tests,
  fixtures or reports (rule of 14 Nov).

## 3. Scope

### A — Housekeeping

1. **`engine.js` sync:** copy the client `src/core/engine.js` (`5100de66`) into
   Coach, run every Coach gate. All pass → keep it. Any fail → restore Coach's
   file, report which gate and why, continue with the rest.
2. **Gate list:** add `node test-steps-autotick.mjs  # MUST end "0 failed" —
   the walk task ticks from Oura steps` to the gate block of each client
   `CLAUDE.md` (it is missing), and the new `test-consent.mjs` (C3 below).

### B — Shared consent module (new, byte-identical in all 5 repos)

`src/core/consent.js`, plain JS, no React:

- `CONSENT_VERSION = "2026-11-28-v1"`.
- `NOTICE_URL = "https://coach.yellowg.fi/privacy.html"`.
- `CONSENT_TEXTS = { C1: { fi, en, title_fi, title_en }, C2: { ... } }` —
  the texts in §6, verbatim.
- `consentState(rows, version = CONSENT_VERSION)` — pure. `rows` = the user's
  consent rows. Returns `{ C1, C2 }`, each one of `"current"` (active row on
  `version`), `"outdated"` (active row on another version), `"none"`, plus
  `given_at` / `ended_at` / `end_reason` of the newest row for display.
- In clients only (Coach imports just the constants and `consentState`):
  `fetchConsents()`, `giveConsent(code, language)`, `withdrawConsent(code)` —
  thin wrappers over `getClient()`; resolve to `{ ok, data, error }`, never
  throw. If the wrappers need `getClient`, put them in each client's
  `supabase.js` instead so `consent.js` stays identical in all 5 — your call,
  report which.

### C — Client app (4 repos, `app.jsx` byte-identical)

1. **Upload gate in `sync.js`.** Add `setUploadsAllowed(bool)`. While false,
   `flushNow()` returns without a network call and **keeps the queue**;
   `pullAndMerge` still reads. Default **false** on every `configureSync` for a
   signed-in user. Set **true** only after `fetchConsents()` succeeds and
   `consentState(...).C1 === "current"`, then flush. Find every other cloud
   write in the client (`grep -n "\.from(\|\.rpc(" src`) and list them in the
   report with how each is gated; `set_coach_sharing`, `give_consent` and
   `withdraw_consent` are user actions and stay ungated.
2. **Consent check on sign-in.** After the existing attach/merge in the
   cloud-sync effect: `fetchConsents()`.
   - Fetch fails (offline etc.) → no screen, uploads stay off, retry when the
     app comes back online or to the foreground. **Never lock a user out on a
     failed fetch.**
   - C1 `"current"` → allow uploads.
   - C1 `"none"` or `"outdated"` → show the consent screen.
3. **Consent screen** (full screen, over the app, signed-in only):
   - Language switch FI / EN, default from `navigator.language` (`fi*` → fi).
   - One-line intro and a link to the notice (`NOTICE_URL`, new tab).
   - C1 box, unticked, labelled required. C2 box, unticked, optional — shown
     only if the user has a wearable connection (`status !== "revoked"`).
   - **Continue** (enabled when C1 is ticked): `giveConsent("C1", lang)`, then
     C2 if ticked. If C2 is shown, was not ticked, and a connection exists:
     confirm first — "Continuing without wearable consent disconnects Oura /
     Polar and deletes the wearable history stored in the app. Your data in
     the Oura or Polar app is not affected." [Back] [Disconnect and delete] →
     the latter calls `withdrawConsent("C2")` (deletes; no C2 row needed).
     Success → close the screen, allow uploads, flush.
   - **Use without an account**: confirm, then the existing `signOut()`. The
     app continues signed out on local data. **Never delete local data.**
   - On an `"outdated"` C1 the screen says the texts have changed.
4. **Wearable connect needs C2.** Tapping Connect (Oura or Polar) without a
   current C2 first shows the C2 text with a tick box; ticked → `giveConsent
   ("C2", lang)` → then the existing connect flow.
5. **Settings → "Privacy and consents"** (signed in): each of C1, C2 with
   status and date (and version if outdated); **Withdraw** per consent with a
   confirm that states the consequence; link to the notice.
   - C2 withdraw → `withdrawConsent("C2")` → reload connections.
   - C1 withdraw confirm text: "This ends coaching. Your coach loses access
     now, wearable connections and the wearable history in the app are
     deleted, and you are signed out. Your training log stays on this phone.
     Data in the cloud is deleted 6 months after coaching ends, or earlier on
     request: juha@yellowg.fi." → `withdrawConsent("C1")` → `signOut()`.
   - Finnish versions of these two confirms: write them, same meaning.
6. **Version:** `APP_VERSION` `5.11.0-beta1` in all four
   `src/core/program-<client>.js`.

New test **`test-consent.mjs`** (byte-identical in the 4 clients), at least:
- `consentState`: none / current / outdated / withdrawn / superseded rows.
- Upload gate: with uploads not allowed, `flushNow` makes no request and the
  queue is unchanged; after allowing, it sends. Use a fake client, as
  `test-steps-autotick.mjs` / `test-notes.mjs` do.
- App in the simulated browser (pattern of `test-notes.mjs`): signed-in user
  with no consent rows → consent screen shown, no upload; Continue → C1
  given, screen gone, upload happens; signed-out user → no screen; consent
  fetch failing → no screen and no upload.
- Show the gate test fails against `main`'s `sync.js` (state it in the report).

### D — Coach

1. **Load** each linked client's consent rows and `coach_links.ended_at` in
   `src/core/data.js` (one select on `consents`, plus the column).
2. **Overview** of a client: a "Consents" line — C1 and C2 each as
   given (date) / outdated / withdrawn (date) / none, via `consentState`.
3. **Coaching end date** on the same card: date input + Save (`rpc
   set_coaching_end`) + Clear; when set, show "Cloud data deletion due:
   <end + 6 months>". Coach's own entry (John) has no link → hide the field.
4. **`privacy.html`**: replace the content with §7 (FI first, then EN, with a
   language jump link at the top). Keep the URL, the page style and the link to
   `terms.html`. Last updated: the date you build it.
5. `COACH_VERSION` `0.14.0`; rebuild the bundle.

## 4. Out of scope

- Intake (Phase 4), C3, automatic 6-month deletion, any server-side check of
  C2 in `wearable-connect` / `wearable-sync` (chat decides and deploys later).
- `terms.html` (its "30 days" line is about deletion on request — consistent).
- Supabase, edge functions, `supabase/functions/`.
- Any programme file content.

## 5. Gates

Each client repo (`npm install` first):

```
node verify-program-delivery.mjs
node test-history-versions.mjs
node test-wearable-scope.mjs
node test-notes.mjs
node test-block-sports.mjs
node test-swap-last.mjs
node test-steps-autotick.mjs
node test-consent.mjs
node verify-wearables.mjs
npm run build
```

Coach: every `test-*.mjs` and `verify*.mjs`; `verify-render.mjs` bundled as
its header says. Then `npm run build`.

All must end `0 failed`. `git restore` report screenshots the browser gates
rewrite before committing. Report md5 of `app.jsx`, `consent.js`, `sync.js`,
`engine.js` (all copies).

## 6. Consent texts — verbatim, version `2026-11-28-v1`

**C1 — Valmennus ja harjoitustiedot (pakollinen) / Coaching and training data (required)**

- FI: Annan nimenomaisen suostumukseni siihen, että Juha Elo käsittelee
  alkukartoituksessa antamiani terveyttä koskevia tietoja (esim. vammat,
  sairaudet, rajoitteet) sekä sovellukseen kirjaamiani harjoitustietoja
  harjoitusohjelmani laatimiseksi ja valmennukseni seuraamiseksi. Voin
  peruuttaa suostumuksen milloin tahansa.
- EN: I explicitly consent to Juha Elo processing the health information I
  give in my intake (for example injuries, conditions, limitations) and the
  training data I log in the app, in order to design my training programme
  and follow my coaching. I can withdraw this consent at any time.

**C2 — Älylaitteiden tiedot (vapaaehtoinen) / Wearable data (optional)**

- FI: Annan nimenomaisen suostumukseni siihen, että sovellus hakee Oura-
  ja/tai Polar-tililtäni uni-, palautumis-, syke-, askel- ja harjoitustietoja
  ja että Juha Elo käyttää niitä valmennukseni seuraamiseen. Voin peruuttaa
  suostumuksen ja katkaista yhteyden milloin tahansa.
- EN: I explicitly consent to the app fetching sleep, recovery, heart-rate,
  step and workout data from my Oura and/or Polar account, and to Juha Elo
  using it to follow my coaching. I can withdraw this consent and disconnect
  at any time.

## 7. Privacy notice content (`privacy.html`)

Keep the existing HTML structure and style; replace the text with the
following, in both languages. Headings as given.

### Tietosuojaseloste (FI)

1. **Rekisterinpitäjä.** Juha Elo, Suomi. Kysymykset, pyynnöt ja valitukset:
   juha@yellowg.fi.
2. **Mihin tietoja käytetään.** Henkilökohtaisen harjoitusohjelman
   laatimiseen, harjoittelun ja palautumisen seuraamiseen sekä
   valmennuspalautteeseen. Sovellus on yksityinen valmennustyökalu: siinä ei
   ole mainontaa eikä analytiikkaa, eikä tietoja myydä tai luovuteta
   markkinointiin.
3. **Mitä tietoja käsitellään.** Nimi ja sähköposti; alkukartoituksen
   vastaukset (tavoitteet, harjoitustausta, vammat ja terveysrajoitteet);
   harjoitusmerkinnät (liikkeet, kuormat, toistot, muistiinpanot,
   kehonpaino, oireasteikot); harjoitusohjelma; sovelluksen asetukset kuten
   maksimisyke; suostumuksella Oura- ja Polar-tiedot (uni, palautuminen,
   leposyke, sykevälivaihtelu, askeleet, harjoitukset sykkeineen). Suuri osa
   näistä on terveystietoja.
4. **Käsittelyn peruste.** Nimenomainen suostumus (EU:n tietosuoja-asetus,
   6 artiklan 1 a kohta ja 9 artiklan 2 a kohta). Suostumuksia on kaksi:
   C1 valmennus ja harjoitustiedot (pakollinen palvelun käyttöön) ja C2
   älylaitteiden tiedot (vapaaehtoinen). Jokainen suostumus tallennetaan
   päivämäärineen ja tekstiversioineen.
5. **Suostumuksen peruuttaminen.** Sovelluksen asetuksissa kohdassa
   ”Privacy and consents”. C2:n peruuttaminen katkaisee Oura- ja
   Polar-yhteydet ja poistaa sovellukseen tallennetut älylaitetiedot heti.
   C1:n peruuttaminen päättää valmennuksen: valmentaja menettää pääsyn
   tietoihisi heti ja sinut kirjataan ulos. Peruuttaminen ei vaikuta sitä
   ennen tehdyn käsittelyn lainmukaisuuteen.
6. **Kuka tietoja näkee.** Sinä itse sovelluksessa. Valmentajasi silloin,
   kun tietojen jakaminen on päällä — voit katkaista jakamisen sovelluksessa
   milloin tahansa. Valmentaja näkee aina suostumustesi tilan. Muut asiakkaat
   eivät näe tietojasi; pääsy on rajattu tietokannassa.
7. **Palvelut, joilla sovellus toimii.** Supabase (tietokanta ja
   kirjautuminen; tiedot sijaitsevat EU:ssa, Irlannissa), Resend
   (kirjautumissähköpostit), Cloudflare (verkkotunnus ja sähköpostin
   välitys), GitHub Pages (sovelluksen tiedostojen jakelu; harjoitustietoja
   ei tallenneta sinne). Oura Health Oy ja Polar Electro Oy ovat itsenäisiä
   palveluja, joista tietoja haetaan vain luvallasi.
8. **Siirrot EU:n ulkopuolelle.** Supabase, Resend ja GitHub ovat
   yhdysvaltalaisia tai kansainvälisiä yrityksiä, ja ne voivat käsitellä osaa
   tiedoista EU:n ja ETA:n ulkopuolella, esimerkiksi Yhdysvalloissa. Niiden
   omien ehtojen mukaan tällaiset siirrot perustuvat Euroopan komission
   vakiosopimuslausekkeisiin.
9. **Säilytys.** Alkukartoituksen vastaukset poistetaan, kun ohjelma on
   laadittu ja harjoitteluun vaikuttavat vamma- ja terveystiedot on siirretty
   ohjelmaan. Muut tiedot poistetaan 6 kuukauden kuluttua valmennuksen
   päättymisestä tai aiemmin pyynnöstäsi. Älylaitetiedot poistetaan heti, kun
   peruutat suostumuksen C2. Suostumusmerkinnät säilytetään yhtä kauan kuin
   tiedot, joita ne koskevat. Oma harjoituslokisi säilyy myös laitteellasi,
   kunnes poistat sen.
10. **Oikeutesi.** Saada pääsy tietoihisi, oikaista ne, poistaa ne, rajoittaa
    tai vastustaa käsittelyä, saada tiedot siirrettävässä muodossa ja
    peruuttaa suostumus. Kirjoita osoitteeseen juha@yellowg.fi; vastaus
    kuukauden kuluessa.
11. **Valitusoikeus.** Voit tehdä valituksen tietosuojavaltuutetun
    toimistolle (tietosuoja.fi).
12. **Muutokset.** Kun suostumustekstit muuttuvat, sovellus pyytää
    suostumuksen uudelleen ennen kuin tietoja käsitellään uusin ehdoin.

### Privacy notice (EN)

1. **Controller.** Juha Elo, Finland. Questions, requests and complaints:
   juha@yellowg.fi.
2. **Purpose.** Designing a personal training programme, following training
   and recovery, and coaching feedback. The app is a private coaching tool: no
   advertising, no analytics, and data is never sold or shared for marketing.
3. **Data processed.** Name and email; intake answers (goals, training
   background, injuries and health limitations); training log (exercises,
   loads, repetitions, notes, body weight, symptom scales); training
   programme; app settings such as maximum heart rate; with consent, Oura and
   Polar data (sleep, recovery, resting heart rate, heart-rate variability,
   steps, workouts with heart rate). Much of this is health data.
4. **Legal basis.** Explicit consent (GDPR Art. 6(1)(a) and Art. 9(2)(a)).
   There are two consents: C1 coaching and training data (required to use the
   service) and C2 wearable data (optional). Each is recorded with its date
   and text version.
5. **Withdrawing consent.** In the app, Settings → "Privacy and consents".
   Withdrawing C2 disconnects Oura and Polar and deletes the wearable data
   stored in the app at once. Withdrawing C1 ends coaching: your coach loses
   access immediately and you are signed out. Withdrawal does not affect the
   lawfulness of processing before it.
6. **Who can see your data.** You, in the app. Your coach, while sharing is
   on — you can turn sharing off in the app at any time. Your coach always
   sees the state of your consents. No other client can see your data; access
   is enforced by the database.
7. **Services used to run the app.** Supabase (database and sign-in; data
   stored in the EU, Ireland), Resend (sign-in emails), Cloudflare (domain
   and email forwarding), GitHub Pages (serves the app's files; no training
   data is stored there). Oura Health Oy and Polar Electro Oy are independent
   services the data is fetched from only with your permission.
8. **Transfers outside the EU.** Supabase, Resend and GitHub are US-based or
   international companies and may process some data outside the EU/EEA, for
   example in the United States. According to their own terms, such transfers
   rely on the European Commission's Standard Contractual Clauses.
9. **Retention.** Intake answers are deleted once the programme is built and
   the injury and health details relevant to training have been copied into
   it. Other data is deleted 6 months after coaching ends, or earlier on
   request. Wearable data is deleted at once when you withdraw C2. Consent
   records are kept as long as the data they cover. Your own training log also
   stays on your device until you delete it.
10. **Your rights.** Access, rectification, erasure, restriction or objection,
    portability, and withdrawal of consent. Write to juha@yellowg.fi; you will
    get an answer within a month.
11. **Right to complain.** You can complain to the Office of the Data
    Protection Ombudsman (tietosuoja.fi).
12. **Changes.** When the consent texts change, the app asks for consent again
    before data is processed on the new terms.

## 8. Order of deployment (for John)

1. Run `briefs/data/step10-phase3/consents-schema.sql` in the PT app SQL
   Editor. **Before** any merge: a client on 5.11.0 with no `consents` table
   would keep its uploads off.
2. Merge Henna → Joonatan → Ville → Juha → Coach.
3. Each user sees the consent screen once on next open.

## 9. Stop rules (beyond the README)

- Any path where a failed consent fetch would block a user or delete local
  data → stop and report.
- The fake-client tests cannot reach the upload path without changing
  `pullAndMerge`'s behaviour for signed-in users → stop and report.
- Anything in §6 or §7 reads wrong in Finnish or English → keep the meaning,
  fix the wording, list each change in the report.

## 10. Open, for John (not for this session)

- Legal review of the texts and the notice (Phase 0 P6), incl. consent vs
  contract as the basis for non-health data, the household exemption, and
  Cloudflare's transfer basis (not checked).
- Server-side C2 check in `wearable-connect` (chat, after this ships).
- Six-month deletion: who runs it and when (SQL by John for now).
