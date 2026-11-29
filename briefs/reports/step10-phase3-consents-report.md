# Step 10 · Phase 3 — Consents and privacy notice · report

Run 29 Nov 2026, cloud session, branch `claude/nice-turing-6eoa7c` in all five repos.
Took the `app.jsx` lock (re-checked at start: no unmerged branch touched `src/app.jsx`).

## Result

**Done.** All of §3 A–D built; every gate ends `0 failed` in all five repos. Nothing
merged, Supabase not touched. **Run `consents-schema.sql` before merging anything** (§8).

## Changes

### Four client repos (identical except the programme file)

| File | Why |
|---|---|
| `src/core/consent.js` (new) | §3 B. Texts (verbatim §6), `CONSENT_VERSION`, `NOTICE_URL`, `consentState()`. No imports. |
| `src/core/supabase.js` | `fetchConsents()`, `giveConsent(code, lang)`, `withdrawConsent(code)` — see decision 1. |
| `src/core/sync.js` | Upload gate: `setUploadsAllowed()`, `uploadsAreAllowed()`. Reset to closed in every `configureSync`; `flushNow` returns with no request and the queue untouched while closed. `pullAndMerge` unchanged. |
| `src/app.jsx` | Consent check after the sign-in merge; consent screen; C2 before Connect; wearable sync gated; Settings → "Privacy and consents"; sign-out closes the gate first. |
| `src/core/program-<client>.js` | `APP_VERSION` `5.11.0-beta1`. |
| `test-consent.mjs` (new) | §3 C test, 73 checks. |
| `test-steps-autotick.mjs` | Fixture only: the stubbed user now has a current C1+C2, else its "uploaded" check correctly fails behind the new gate. |
| `CLAUDE.md` | Gate list: `test-steps-autotick.mjs` and `test-consent.mjs` added. |
| `bundle.js`, `styles.css` | Build output. |

### Coach

| File | Why |
|---|---|
| `src/core/engine.js` | §3 A1: client copy `5100de66`. All Coach gates passed with it → kept. |
| `src/core/consent.js` (new) | Same file as the clients. Coach imports only `consentState` (via consent-view). |
| `src/core/consent-view.js` (new) | Pure: `consentSummary()`, `deletionDue()` (end + 6 calendar months, day clamped to month end), `fmtDate()`. |
| `src/core/data.js` | `coach_links` select adds `ended_at`; one unfiltered select on `consents` (RLS decides, like every query there), grouped per user; a consents error degrades instead of blanking the page. Roster clients carry `endedAt`. New `setCoachingEnd(client, date\|null)` → `rpc set_coaching_end`. `loadAll(me, opts)` takes `opts.client` for tests (as `deleteFutureVersion` already does). |
| `src/app.jsx` | `ConsentCard` on the Overview tab: C1/C2 as given (date) / outdated / withdrawn (date) / none; end-date input + Save + Clear; "Cloud data deletion due: …" when set. Shown **also when sharing is paused** — withdrawing C1 is what pauses it. Hidden end-date field on the coach's own entry. |
| `src/config.jsx` | `COACH_VERSION` `0.14.0`. |
| `privacy.html` | §7, FI first then EN, jump links at top, same URL/style, terms link kept, "Päivitetty 29.11.2026 / Last updated 29 November 2026". |
| `verify-consents.mjs` (new) | 23 checks: display rules, `setCoachingEnd`, `loadAll` queries, the card rendered through `PersonPanel`. |
| `verify-browser.mjs`, `verify-browser-overview.mjs` | One-line fixture update each: their `data.js` stub lists every export `app.jsx` imports, so `setCoachingEnd` was added (same convention as `deleteFutureVersion`). |
| `bundle.js`, `styles.css` | Build output. |
| `briefs/reports/step10-phase3/*.png` | Screenshots (see below). |

## Decisions taken inside the brief's latitude

1. **Wrappers live in each client's `supabase.js`**, not in `consent.js`, so `consent.js` has no imports and is identical in all 5.
2. **`fetchConsents` filters `user_id = <signed-in user>`.** The `consents` select policy also returns linked clients' rows to a coach, and John signs in to his own client app — the same trap as `loadWearables`. Tested (`user_id=eq.` in the request).
3. **`consentState(rows)` returns `{ C1: "current"|"outdated"|"none", C2: …, detail: { C1: {given_at, ended_at, end_reason, text_version, language}, C2: … } }`** so `.C1 === "current"` works as the brief writes it; display fields are in `detail`.
4. **Consent check runs after the merge whether or not the pull succeeded.** A failed pull no longer skips it.
5. **Consent screen waits for the first wearable read** to finish (either way), so it knows whether to show C2. A failed wearable read → no C2 box (nothing to disconnect is known).
6. **Continue with C2 shown but unticked**: confirm first, nothing sent; on "Disconnect and delete" → `give_consent C1` then `withdraw_consent C2`.
7. **Settings sync line** reads "Saved on this device. Nothing is uploaded until your consent is confirmed." while C1 is not current; "Sync now" then re-reads consents instead of flushing.
8. **`verify-theme.mjs` (not a brief gate) counts exactly 8 `useTheme()` callers.** Rather than edit that test, the five new components take the live theme as a prop from `AppInner` (whose value comes from `useTheme()`); the C2 prompt uses `BG` instead of an `rgba()` literal. `verify-theme` passes in all four. Alternative if John prefers the hook convention: bump that count to 13.

## Every cloud write in the client, and its gate

| Write | Where | Gate |
|---|---|---|
| `day_logs` upsert | `sync.js flushNow` | Upload gate (C1 current) |
| `day_overrides` upsert / delete | `sync.js flushNow` | Upload gate |
| `user_settings` upsert | `sync.js flushNow` | Upload gate |
| `wearable-sync` edge function (writes vendor data to the cloud) | `wearables.js syncVendor`, called from `app.jsx` (on open, on return after 10 min, "Fetch") | `app.jsx`: only when C1 **and** C2 are current. `wearables.js` itself unchanged (its `verify-wearables` strips its imports by regex). |
| `wearable-connect` edge function | `wearables.js connectUrl` via `startConnect` | User action; needs a current C2 first (§3 C4) |
| `rpc set_coach_sharing` | `supabase.js` | User action — ungated, per brief |
| `rpc give_consent` / `withdraw_consent` | `supabase.js` | User action — ungated, per brief |

Reads (`day_logs`, `day_overrides`, `user_settings`, `programs`, `coach_links`, `wearable_*`, `consents`) are not gated. `grep -n "\.from(\|\.rpc(\|functions/v1" src` finds nothing else.

## Gates

Each client (`npm install` first). Identical results in Henna, Joonatan, Ville and Juha:

```
verify-program-delivery   95 passed, 0 failed
test-history-versions     29 passed, 0 failed
test-wearable-scope       10 passed, 0 failed
test-notes                15 passed, 0 failed
test-block-sports         30 passed, 0 failed
test-swap-last            12 passed, 0 failed
test-steps-autotick       32 passed, 0 failed
test-consent              73 passed, 0 failed
verify-wearables          23 passed, 0 failed
npm run build             bundle.js 958.7kb / 953.7kb / 964.0kb / 976.6kb, tailwind Done
```

Also run, not in the brief's list, all pass in all four: `verify-otp`, `verify-start`, `verify-theme`,
`verify-time`, `verify-train`, `test-cardio`, `test-cardio-client`, `test-categories`, `test-overrides`,
`test-program-view`, `test-program-view-equivalence`, `test-progress-merge`, `test-wearable-results`.

**Gate test against `main`'s `sync.js`** (`be0d5d82` swapped in, then restored): part 2 of
`test-consent.mjs` reports 6 FAIL — no `setUploadsAllowed` export; `flushNow` makes a request while not
allowed; the queue changes; the pull's queued day is written; a new `configureSync` does not close the
gate. Part 3 cannot bundle (the app imports the missing export). Total `15 passed, 7 failed`.
A first draft of the test had a fake client that was silently not wired in (esbuild inlined a second
copy); it now checks `isSyncing() === true` before any "no request" assertion.

Coach (with the new `engine.js`):

```
test-oura-hr                 17 passed, 0 failed
test-wearable-results        29 passed, 0 failed
verify-adherence             36/36 checks passed.
verify-auto-validator        9 passed, 0 failed
verify-browser-overview      All overview browser checks passed.
verify-browser               All browser checks passed.
verify-consents              23 passed, 0 failed
verify-delete                13 passed, 0 failed
verify-editor                64 passed, 0 failed
verify-logweek               84 passed, 0 failed
verify-overview              114 passed, 0 failed
verify-progress              40 passed, 0 failed
verify-publish               31/31 checks passed.
verify-recovery              13 passed, 0 failed
verify-ski-slot              13 passed, 0 failed
verify-validator             ALL CHECKS PASSED
verify                       ALL CHECKS PASSED
verify-render (bundled)      All render checks passed.
npm run build                bundle.js 994.8kb, tailwind Done
```

Screenshots the browser gates rewrite were restored with `git restore` before committing.

## Hashes (md5, first 8)

| File | Henna | Joonatan | Ville | Juha | Coach |
|---|---|---|---|---|---|
| `src/app.jsx` | cc30a04c | cc30a04c | cc30a04c | cc30a04c | (own) a335cb91 |
| `src/core/consent.js` | 0e7d80f6 | 0e7d80f6 | 0e7d80f6 | 0e7d80f6 | 0e7d80f6 |
| `src/core/sync.js` | 76b07e62 | 76b07e62 | 76b07e62 | 76b07e62 | — |
| `src/core/engine.js` | 5100de66 | 5100de66 | 5100de66 | 5100de66 | 5100de66 |
| `src/core/supabase.js` | 7068be4e | 7068be4e | 7068be4e | 7068be4e | (own, unchanged) 76e60558 |
| `src/core/wearables.js` | 58fcfb08 | 58fcfb08 | 58fcfb08 | 58fcfb08 | — |
| `src/core/categories.jsx` | 47a9ce53 ×4 (unchanged) | | | | — |
| `src/core/program-schema.js` | 525e1bfe ×5 (unchanged) | | | | |
| `src/core/cardio.js` | b2bf0cfd ×5 (unchanged) | | | | |
| `test-consent.mjs` | 83dd5686 | 83dd5686 | 83dd5686 | 83dd5686 | — |
| `test-steps-autotick.mjs` | c874bbac | c874bbac | c874bbac | c874bbac | — |
| `CLAUDE.md` | af345721 | af345721 | af345721 | af345721 | — |

`APP_VERSION` `5.11.0-beta1` in all four programme files; `COACH_VERSION` `0.14.0`.

## Wording (§9)

The six consent texts and titles are verbatim (checked by script against §6). `privacy.html` is
verbatim against §7 (checked by script) except **one change**:

- FI §4: "6 artiklan 1 a kohta ja 9 artiklan 2 a kohta" → **"6 artiklan 1 kohdan a alakohta ja
  9 artiklan 2 kohdan a alakohta"** — the Finnish form for Art. 6(1)(a) / 9(2)(a). Same meaning.

Added (not in §7): a one-line lede under each heading (adapted from the old page's lede, plus the
date and the language jump link) and a bilingual footer.

**Text written in this session — please read** (FI is mine; the brief gave EN only where noted):

| Where | EN | FI |
|---|---|---|
| Screen title | Your consent / The consent texts have changed | Suostumuksesi / Suostumustekstit ovat muuttuneet |
| Intro | Your training log is saved to your account and shared with your coach only with your consent. | Harjoitustietosi tallennetaan tilillesi ja jaetaan valmentajallesi vain suostumuksellasi. |
| Outdated line | Please read them and confirm again to keep using your account. | Lue ne ja vahvista uudelleen, jotta voit jatkaa tilisi käyttöä. |
| C2 decline confirm (EN from brief) | Continuing without wearable consent disconnects Oura / Polar … not affected. | Jos jatkat ilman älylaitesuostumusta, Oura- / Polar-yhteys katkaistaan ja sovellukseen tallennettu älylaitehistoria poistetaan. Oura- tai Polar-sovelluksessa olevat tietosi eivät muutu. |
| "Use without an account" confirm | Use the app without an account? You are signed out on this phone. Your training log stays here and the app keeps working, but nothing is saved to your account or shared with your coach. | Käytetäänkö sovellusta ilman tiliä? Sinut kirjataan ulos tällä puhelimella. Harjoituslokisi säilyy täällä ja sovellus toimii edelleen, mutta mitään ei tallenneta tilillesi eikä jaeta valmentajallesi. |
| C1 withdraw confirm (EN from brief) | This ends coaching. … juha@yellowg.fi. | Tämä päättää valmennuksen. Valmentajasi menettää pääsyn tietoihisi heti, älylaiteyhteydet ja sovellukseen tallennettu älylaitehistoria poistetaan, ja sinut kirjataan ulos. Harjoituslokisi säilyy tällä puhelimella. Pilvessä olevat tiedot poistetaan 6 kuukauden kuluttua valmennuksen päättymisestä tai aiemmin pyynnöstä: juha@yellowg.fi. |
| C2 withdraw confirm | This disconnects Oura and Polar and deletes the wearable history stored in the app. Your data in the Oura or Polar app is not affected. | Tämä katkaisee Oura- ja Polar-yhteydet ja poistaa sovellukseen tallennetun älylaitehistorian. Oura- tai Polar-sovelluksessa olevat tietosi eivät muutu. |
| Buttons | Continue · Use without an account · Back · Disconnect and delete · Sign out · Withdraw · Withdraw and sign out · Withdraw and delete | Jatka · Käytä ilman tiliä · Takaisin · Katkaise ja poista · Kirjaudu ulos · Peru · Peru ja kirjaudu ulos · Peru ja poista |
| Status | Given d.m.yyyy · Given … on an older text (v). Confirm again to continue. · Withdrawn d.m.yyyy · Not given | Annettu … · Annettu … vanhemmalle tekstille (v). Vahvista uudelleen jatkaaksesi. · Peruttu … · Ei annettu |

The Settings section is titled "Privacy and consents" in both languages, because the notice names it that way in both.

## Screenshots (`briefs/reports/step10-phase3/`)

Network stubbed, Henna build, 390 px: `client-consent-en-390.png`, `client-consent-fi-390.png`
(browser language fi-FI → FI by default), `client-consent-c2-confirm-en-390.png`,
`client-settings-privacy-c1-confirm-en.png`. Coach: `coach-overview-consents.png` (card rendered
with the Coach stylesheet: given / withdrawn with end date and deletion due).

## Open

- **Order matters (as §8 says).** Before the SQL runs: clients read `consents` → error → no screen,
  uploads stay off and queue locally (nothing lost, nothing uploaded). The Coach's `coach_links` select
  now names `ended_at` → before the SQL the **whole dashboard** shows a load error. The consents read
  itself degrades.
- **Coach `index.html` loads `bundle.js?v=0.12.2`** — not bumped for 0.13.x either. Out of scope, so
  untouched; a returning coach browser may keep a cached older bundle until it revalidates.
- `postgrest-js` 2.117 retries HTTP 503/520 on reads by itself; a failing consent read can take a few
  seconds to report. It never blocks the app — only the screen and uploads wait.
- John's own app (Juha-PTapp) shows the consent screen to John too: every signed-in user, as written.
- Wearable sync is gated in the client only; the server-side C2 check stays with chat (§4).
- The Supabase region ("EU, Ireland") and the processors' transfer terms in the notice were taken
  from the brief, not verified here (no database access by design). Legal review remains §10.
