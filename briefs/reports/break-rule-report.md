# Break rule: sessions pause by a daily score · report

Run 1 Jan 2027, cloud session, branch `claude/friendly-fermat-azqrw9`, all five repos.

## Result

**Done.** The whole brief is built and every gate ends with no failures. A programme
without `breakRule` gives the same results as before. Supabase was not touched and
nothing is merged. **The `app.jsx` lock holds until the four client PRs are merged.**

Clients `5.14.0-beta1`, Coach `0.17.0`. No programme has the rule yet, so merging changes
nothing anyone sees, apart from the sign-in text and the free step target.

## Fix after review

A 4, a 2 the next day, then a 3 on the first possible release day gave "ease". It must
stay "break", because a 3 releases nothing. The gap was in the brief's reference logic.

- `src/core/break-rule.js` (all five) and `briefs/data/break-rule/break-rule.mjs`: a day is
  now settled after its own score is read, also on a day without a score.
- Two cases added to `break-rule.cases.mjs` and `test-break-rule.mjs`. The first failed
  before the fix and passes now.
- Checked on 30,000 random logs: a score above 2 never ends a break, and the phase
  changed only from this case onward.
- All five were rebuilt and every gate was run again. The gate lines and hashes below are
  from that run.

## Changes

**The four clients (same change in each)**

| File | Why |
|---|---|
| `src/core/break-rule.js` (new) | The rule: score, phase and earliest date, worked out from the log each time. Stores nothing. |
| `src/core/engine.js` | Paused sessions and exercises are marked and left out of the percentage. `buildHistoryRows` takes `scoreLog`. |
| `src/core/program-schema.js` | Accepts `breakRule` and rejects a broken one with a readable reason. |
| `src/app.jsx` | Banner, question and advice, badge, "Do it anyway", "Choose a replacement", first-step buttons, Calendar label. The sentence about a Safari link is gone from the sign-in text. |
| `src/core/program-<client>.js` | Version. |
| `test-break-rule.mjs` (new) | The 21 cases (19, and two from the review) and the other checks in §6.1. |
| `test-break-rule-app.mjs` (new) | §6.2, on the real app. |
| `verify-theme.mjs` | **Existing test changed:** it pins the number of themed components, now 14 instead of 12 (the badge and the banner). |
| `CLAUDE.md` | The two new tests. |
| `bundle.js`, `styles.css` | Build output. |

**Coach**

| File | Why |
|---|---|
| `src/core/break-rule.js`, `engine.js`, `program-schema.js`, `test-break-rule.mjs` | Copies of the shared files. |
| `src/core/adherence.js`, `src/core/progress.js` | The full log as `scoreLog`, so a break that began under an earlier version still holds. |
| `src/core/logweek.js`, `src/logweek.jsx` | "on a break" in the Training log instead of missed. |
| `src/core/publish.js` | A readable error at Check when a block the rule names is retired. |
| `src/core/validate-program.js` | §5b, the step target. |
| `src/config.jsx`, `index.html`, `intake.html` | Version. |
| `verify-break-rule.mjs` (new), `verify-validator.mjs` | Checks for §5 and §5b. |
| `bundle.js` | Build output. |

## Screenshots (390 px, made-up programme and scores)

- [Today, on a break, with the question and advice](break-rule/1-today-break.png)
- [Train, paused exercise](break-rule/2-train-break.png)
- [Train, choosing a replacement](break-rule/3-train-replacement.png)
- [Calendar day panel](break-rule/4-calendar.png)
- [Today, caution](break-rule/5-today-caution.png)
- [Today, waiting for the first step](break-rule/6-today-first-step.png)
- [Coach, Training log day card](break-rule/7-coach-day-card.png)

## Extra checks

- The rule was compared with the reference in `briefs/data/break-rule/` on 600,000 random
  days: no differences.
- Five deliberate faults were put in the code. Each failed at least one test.

## Gates

Last line of each gate. Every gate exits 0, and every build too.

**The four clients**

| Gate | Henna | Joonatan | Ville | Juha |
|---|---|---|---|---|
| `test-block-sports.mjs` | 30 passed, 0 failed | 30 passed, 0 failed | 30 passed, 0 failed | 30 passed, 0 failed |
| `test-break-rule-app.mjs` | 47 passed, 0 failed | 47 passed, 0 failed | 47 passed, 0 failed | 47 passed, 0 failed |
| `test-break-rule.mjs` | 60 passed, 0 failed | 60 passed, 0 failed | 60 passed, 0 failed | 60 passed, 0 failed |
| `test-cardio-client.mjs` | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed |
| `test-cardio.mjs` | 101 passed, 0 failed | 101 passed, 0 failed | 101 passed, 0 failed | 101 passed, 0 failed |
| `test-categories.mjs` | 30 passed, 0 failed | 30 passed, 0 failed | 36 passed, 0 failed | 38 passed, 0 failed |
| `test-consent.mjs` | 73 passed, 0 failed | 73 passed, 0 failed | 73 passed, 0 failed | 73 passed, 0 failed |
| `test-garmin-data.mjs` | 16 ok, 0 failed | 16 ok, 0 failed | 16 ok, 0 failed | 16 ok, 0 failed |
| `test-garmin-status.mjs` | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed |
| `test-history-versions.mjs` | 29 passed, 0 failed | 29 passed, 0 failed | 29 passed, 0 failed | 29 passed, 0 failed |
| `test-movements.mjs` | 29 passed, 0 failed | 35 passed, 0 failed | 35 passed, 0 failed | 35 passed, 0 failed |
| `test-notes.mjs` | 15 passed, 0 failed | 15 passed, 0 failed | 15 passed, 0 failed | 15 passed, 0 failed |
| `test-overrides.mjs` | 7 passed, 0 failed | 7 passed, 0 failed | 7 passed, 0 failed | 7 passed, 0 failed |
| `test-program-view-equivalence.mjs` | 198 passed, 0 failed | 170 passed, 0 failed | 37 passed, 0 failed | 254 passed, 0 failed |
| `test-program-view.mjs` | 46 passed, 0 failed | 46 passed, 0 failed | 46 passed, 0 failed | 46 passed, 0 failed |
| `test-progress-merge.mjs` | 15 passed, 0 failed | 15 passed, 0 failed | 15 passed, 0 failed | 15 passed, 0 failed |
| `test-steps-autotick.mjs` | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed |
| `test-swap-last.mjs` | 17 passed, 0 failed | 17 passed, 0 failed | 17 passed, 0 failed | 17 passed, 0 failed |
| `test-two-devices.mjs` | 12 passed, 0 failed | 12 passed, 0 failed | 12 passed, 0 failed | 12 passed, 0 failed |
| `test-wearable-results.mjs` | 29 passed, 0 failed | 29 passed, 0 failed | 29 passed, 0 failed | 29 passed, 0 failed |
| `test-wearable-scope.mjs` | 10 passed, 0 failed | 10 passed, 0 failed | 10 passed, 0 failed | 10 passed, 0 failed |
| `verify-otp.mjs` | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed |
| `verify-program-delivery.mjs` | 95 passed, 0 failed | 95 passed, 0 failed | 95 passed, 0 failed | 95 passed, 0 failed |
| `verify-start.mjs` | 5 passed, 0 failed | 5 passed, 0 failed | 5 passed, 0 failed | 5 passed, 0 failed |
| `verify-theme.mjs` | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED |
| `verify-time.mjs` | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed |
| `verify-train.mjs` | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED |
| `verify-wearables.mjs` | 23 passed, 0 failed | 23 passed, 0 failed | 23 passed, 0 failed | 23 passed, 0 failed |

**Coach**

| Gate | Last line |
|---|---|
| `test-break-rule.mjs` | 70 passed, 0 failed |
| `test-client-invite.mjs` | 13 passed, 0 failed |
| `test-garmin-sync.mjs` | ALL PASSED |
| `test-oura-hr.mjs` | 17 passed, 0 failed |
| `test-wearable-connect.mjs` | 9 passed, 0 failed |
| `test-wearable-results.mjs` | 29 passed, 0 failed |
| `test-wearable-sync-c2.mjs` | 8 passed, 0 failed |
| `verify-adherence.mjs` | 36/36 checks passed. |
| `verify-auto-validator.mjs` | 9 passed, 0 failed |
| `verify-break-rule.mjs` | 14 passed, 0 failed |
| `verify-browser-overview.mjs` | All overview browser checks passed. |
| `verify-browser.mjs` | All browser checks passed. |
| `verify-cachebust.mjs` | 9 passed, 0 failed |
| `verify-consents.mjs` | 23 passed, 0 failed |
| `verify-delete.mjs` | 13 passed, 0 failed |
| `verify-editor.mjs` | 64 passed, 0 failed |
| `verify-first-programme-browser.mjs` | 17 passed, 0 failed |
| `verify-first-programme.mjs` | 37 passed, 0 failed |
| `verify-intake-coach.mjs` | 18 passed, 0 failed |
| `verify-intake-page.mjs` | 21 passed, 0 failed |
| `verify-intake.mjs` | 18 passed, 0 failed |
| `verify-logweek.mjs` | 84 passed, 0 failed |
| `verify-overview.mjs` | 120 passed, 0 failed |
| `verify-progress.mjs` | 45 passed, 0 failed |
| `verify-publish.mjs` | 31/31 checks passed. |
| `verify-recovery.mjs` | 14 passed, 0 failed |
| `verify-render.mjs` | All render checks passed. |
| `verify-sign-in.mjs` | 7 passed, 0 failed |
| `verify-ski-slot.mjs` | 13 passed, 0 failed |
| `verify-validator.mjs` | ALL CHECKS PASSED |
| `verify.mjs` | ALL CHECKS PASSED |

`test-garmin-sync.mjs` and `verify-render.mjs` were run with the set-up their own headers ask for.

## Hashes

SHA-256, checked after the last build.

| File | Same in | Hash |
|---|---|---|
| `src/core/break-rule.js` | all five | `fd753188dba9ad6af0c6dbc370028d3b1503e04779c53cb8c3f9ddc6d91ececb` |
| `src/core/engine.js` | all five | `2694a7ca8dad249bc2f32472c3c677e2a0d2ec1e10f3244b5dca9106464c2a86` |
| `src/core/program-schema.js` | all five | `0c145775374389b0c1f37d0494224adc43af1d571b134e6aa9a5e4bf53829888` |
| `test-break-rule.mjs` | all five | `0c73446fcba45422b654b7f8404b8dbca9d9bb3cb2bd0cd708075da6cea0750a` |
| `src/app.jsx` | the four clients | `94c61fcbe7b230f6fd6de4af588f113a2c929773f448e0b59c2deee5381988fb` |
| `CLAUDE.md` | the four clients | `61e32023e856964ae5c0e4a5c0168d4cc318bdc1516ec01c929325282e963b8a` |
| `test-break-rule-app.mjs` | the four clients | `8c54782c42befd8d6f5d8724bb5b1a95b8650bda00da616e843593646850584c` |
| `verify-theme.mjs` | the four clients | `4074ee25f7aff037dfe1786ec69d8c8ff5dcb3ac90e63c87f55200c2ef813b16` |

## Open

**Decided in the review: both stay as built**

1. A future day shows a break only before the earliest release date, and nothing in
   caution or while waiting for the first step.
2. A rule that names a retired block stops every publish for that client, until the block
   is restored or the rule is changed.

**Different from the brief**

- Coach was at `0.16.1`, not `0.16.0`. It went to `0.17.0` as written.
- The screen checks are in their own file, `test-break-rule-app.mjs`, because
  `test-break-rule.mjs` has to be the same in Coach, which has no client app.
- `adherence.js` also looks up the programme for each earlier day, as the client does.
  Without it, a first step logged under an earlier version could be missed.

**Behaviour the brief left open**

- Sets already logged on a paused exercise stay visible. They are never hidden.
- `program-schema.js` also rejects a wrong type in `title`, `notes` and `advice`, since
  those would crash the app.
- A free step target still shows as a renamed task in the change list at Check, but no
  longer blocks.
- `test-break-rule.mjs` compares with the old engine through git history. In a copy
  without that history it prints a note and leaves that one comparison out.
