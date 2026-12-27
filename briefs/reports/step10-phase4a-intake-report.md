# Step 10 · Phase 4a — Invite and intake · report

Run 27 Dec 2026, cloud session, branch `claude/eager-franklin-3r4jjv`. Coach only.

## Result

**Done.** All of §3 A–D is built and every gate passes. Supabase was not touched and
nothing is merged. **The live run (§6 step 5) is still needed:** the tests use a
fake server and cannot see table permissions.

## Changes

| File | Why |
|---|---|
| `intake.html`, `src/intake-entry.jsx`, `src/intake.jsx` (new) | A. The client's page. |
| `src/core/intake-client.js` (new) | A. Its Supabase calls, own session key `ptAppIntake_auth`, and the draft. Reads are filtered to the signed-in person, because a coach's account can also read clients' rows. |
| `src/intake-coach.jsx` (new) | B. Invite panel, Intake card, publishing warning. Its own file because `app.jsx` and `editor.jsx` both use it. |
| `src/core/data.js` | B. Tenth query (`intakes`), `openIntake`, `closeIntake`, `inviteClient`. |
| `src/app.jsx`, `src/editor.jsx` | B. The above wired in; Publish disabled until ticked. |
| `privacy.html` | C. The three additions in both languages; dated 27.12.2026. |
| `src/config.jsx`, `index.html`, `package.json` | D. `0.15.0`; the build also makes `intake.js`. |
| `verify-cachebust.mjs` | D. Also checks `intake.html`. |
| `verify-intake-page.mjs`, `verify-intake-coach.mjs` (new) | D. 20 and 14 checks. |
| `fixtures/fake-supabase.mjs` (new) | Shared by those two: the real supabase-js runs against a fake server, so storage keys and request bodies are the real ones. |
| `verify-browser.mjs`, `verify-browser-overview.mjs` | One line each: their `data.js` stub lists every export `app.jsx` imports. |
| `bundle.js`, `intake.js`, `styles.css` | Build output. |

A new client without programme or logs rendered on every tab; nothing needed fixing.

The new gates were also run against six deliberate faults (shared session key, uncleaned
answers, unfiltered read, failed read ignored, each Publish button unblocked). Each fault
failed at least one check.

## Behaviour the brief left open

- Editing already-sent answers and closing the tab: the sent view returns with "You have
  changes that have not been sent", and Edit continues from them.
- The "I have copied what matters" tick belongs to one submission. If the client's changed
  answers are loaded, it must be ticked again.
- Enter in a field never sends; only the Send button does.
- Short texts the brief did not give (buttons, errors) are mine, in `TEXT` at the top of
  `src/intake.jsx`. **The Finnish needs John's read-through.**

## Gates

```
test-client-invite.mjs: 13 passed, 0 failed
test-oura-hr.mjs: test-oura-hr: 17 passed, 0 failed
test-wearable-connect.mjs: 9 passed, 0 failed
test-wearable-results.mjs: test-wearable-results: 29 passed, 0 failed
test-wearable-sync-c2.mjs: 8 passed, 0 failed
verify-adherence.mjs: 36/36 checks passed.
verify-auto-validator.mjs: 9 passed, 0 failed
verify-browser-overview.mjs: All overview browser checks passed.
verify-browser.mjs: All browser checks passed.
verify-cachebust.mjs: 9 passed, 0 failed
verify-consents.mjs: verify-consents: 23 passed, 0 failed
verify-delete.mjs: verify-delete: 13 passed, 0 failed
verify-editor.mjs: 64 passed, 0 failed
verify-intake-coach.mjs: 14 passed, 0 failed
verify-intake-page.mjs: 20 passed, 0 failed
verify-intake.mjs: 17 passed, 0 failed
verify-logweek.mjs: verify-logweek: 84 passed, 0 failed
verify-overview.mjs: verify-overview: 114 passed, 0 failed
verify-progress.mjs: verify-progress: 40 passed, 0 failed
verify-publish.mjs: 31/31 checks passed.
verify-recovery.mjs: verify-recovery: 13 passed, 0 failed
verify-render.mjs: All render checks passed.
verify-ski-slot.mjs: 13 passed, 0 failed
verify-validator.mjs: ALL CHECKS PASSED
verify.mjs: ALL CHECKS PASSED
npm run build: done, no errors
```

## Hashes

None: no file shared with the client repos was changed.

## Open — for John to decide

1. **Publishing can delete answers John has not seen.** The warning uses what Coach loaded.
   If a client sends (or changes) answers after that, or the intake read failed, Publish
   shows no warning or an outdated one, and the database still deletes the answers. Option:
   read the intake again just before publishing, and stop if it changed or cannot be read.
2. **The "closed" text after withdrawal.** Someone who withdrew C1 and signs in again reads
   "your programme is being made or is ready", as the brief specifies for every closed
   intake. A separate text for `withdrawn` would be more accurate.

## Before use

- §6 step 2: add `https://coach.yellowg.fi/intake.html` to the Redirect URLs in Supabase.
- §6 step 5: the live run. Also check that the sign-in email shows a **6-digit code**; the
  page accepts exactly six digits.

## Screenshots (made-up answers)

In `step10-phase4a/`: 1 sign-in, 2 consent, 3 form step, 4 sent (all 390 px), 5 Coach card,
6 invite, 7 publishing warning.

## Added in chat review, 27 Dec 2026

- **Open 1 fixed.** Both Publish buttons ask the database once more right before
  publishing (`checkIntakeSeen`, dates only). Unseen answers, or a failed read, stop the
  publish; new answers are loaded and must be ticked. A few milliseconds between that
  question and the insert remain uncovered.
- **Open 2 fixed.** An intake closed by withdrawal says so.
- Sign-in text: the invitation comes from John, not by email, so the page now says "the
  address given in your invitation".
- `verify-intake-coach.mjs` now has 18 checks and `verify-intake-page.mjs` 21.
