# Weekly review: a card on Today, a history in Progress · report

Run 2 Jan 2027, cloud session, branch `claude/adoring-clarke-zor4z3`.

## Result

**Done.** The whole brief is built in the four clients, `5.16.0-beta1`, and every gate
ends with no failures. Nothing in the brief contradicted the code. Supabase was not
touched and nothing is merged. **The `app.jsx` lock holds until the four client PRs are
merged.** Coach gets this report only.

Pull requests: [Henna](https://github.com/YellowG-dev/Henna-PTapp/pull/30), [Joonatan](https://github.com/YellowG-dev/Joonatan-PTapp/pull/28), [Ville](https://github.com/YellowG-dev/Ville-PTapp/pull/29), [Juha](https://github.com/YellowG-dev/Juha-PTapp/pull/28).

**Not tested:** the real table. Every check ran against a fake server that follows the
brief's description of it. The first real Done is the first real test of the save.

## Changed after the review

- An idea's title ends with a full stop in the list too, unless it already ends with
  . ! or ?. One helper, `asSentence`, does this in both places.
- The filled button is Read while the card is closed, and Done once it is open. Both now
  have a border, so they stay the same size when they trade places. Each is about 1 px
  wider or narrower than before.
- `test-weekly-review.mjs` has a check for each. Everything was rebuilt and every gate was
  run again. The gate lines, hashes and screenshots below are from that run.

## Changes

The same in each client:

| File | Why |
|---|---|
| `src/core/weekly-review.js` (new) | The logic from the brief, copied without a change. |
| `src/core/wearables.js` | `loadReviews` and `clearReview`. |
| `src/app.jsx` | The card, the section in Progress, and one component for the full text in both. |
| `src/core/program-<client>.js` | Version. |
| `test-weekly-review.mjs` (new) | The 12 cases, and the checks in §5 on the real app. |
| `CLAUDE.md` | The new test. |
| `bundle.js`, `styles.css` | Build output. `styles.css` only gains classes. |

No existing test was changed.

## Screenshots (390 px, made-up programme, texts and dates)

- [Today, closed](weekly-review/1-today-closed.png)
- [Today, open](weekly-review/2-today-open.png)
- [Progress](weekly-review/3-progress.png)

## Extra checks

- **No visible difference without reviews:** in each repo the test builds `origin/main` and
  compares Today, Train, Calendar, Progress and Program, with and without a log. All are
  identical. This part stops by itself once the feature is on `main`, and prints a note.
- **Sixteen deliberate faults**, four of them in the review changes, were put in a copy of the code. Each failed at least one check.
- In Chromium at 390 px, all the new buttons inside the card and the section are at least 44 px
  high and nothing runs off the side.

## Gates

Last line of each gate. Every gate exits 0, and every build too.

| Gate | Henna | Joonatan | Ville | Juha |
|---|---|---|---|---|
| `test-block-sports.mjs` | 30 passed, 0 failed | 30 passed, 0 failed | 30 passed, 0 failed | 30 passed, 0 failed |
| `test-break-rule-app.mjs` | 47 passed, 0 failed | 47 passed, 0 failed | 47 passed, 0 failed | 47 passed, 0 failed |
| `test-break-rule.mjs` | 60 passed, 0 failed | 60 passed, 0 failed | 60 passed, 0 failed | 60 passed, 0 failed |
| `test-cardio-client.mjs` | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed |
| `test-cardio.mjs` | 101 passed, 0 failed | 101 passed, 0 failed | 101 passed, 0 failed | 101 passed, 0 failed |
| `test-categories.mjs` | 30 passed, 0 failed | 30 passed, 0 failed | 36 passed, 0 failed | 38 passed, 0 failed |
| `test-consent.mjs` | 73 passed, 0 failed | 73 passed, 0 failed | 73 passed, 0 failed | 73 passed, 0 failed |
| `test-food.mjs` | 37 passed, 0 failed | 37 passed, 0 failed | 37 passed, 0 failed | 37 passed, 0 failed |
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
| `test-weekly-review.mjs` | 62 passed, 0 failed | 62 passed, 0 failed | 62 passed, 0 failed | 62 passed, 0 failed |
| `verify-otp.mjs` | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed | 9 passed, 0 failed |
| `verify-program-delivery.mjs` | 95 passed, 0 failed | 95 passed, 0 failed | 95 passed, 0 failed | 95 passed, 0 failed |
| `verify-start.mjs` | 5 passed, 0 failed | 5 passed, 0 failed | 5 passed, 0 failed | 5 passed, 0 failed |
| `verify-theme.mjs` | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED |
| `verify-time.mjs` | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed | 32 passed, 0 failed |
| `verify-train.mjs` | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED | ALL CHECKS PASSED |
| `verify-wearables.mjs` | 23 passed, 0 failed | 23 passed, 0 failed | 23 passed, 0 failed | 23 passed, 0 failed |

## Hashes

SHA-256, the same in the four clients.

| File | Hash |
|---|---|
| `src/app.jsx` | `c3d665aea9551ad9e6393e8f9a7f3b4752fcf8a40fe5a09c095f70824b7adf8c` |
| `src/core/wearables.js` | `e1d2c06466185e5ce955393fe419e7d68f3405f8e0f89d14a709a0aea86cccd3` |
| `src/core/weekly-review.js` | `04532ffef8f12ee207b16f04740d2c5a643b262eadb8f84de2aa2a0a9b9cddcc` |
| `test-weekly-review.mjs` | `a81c6a7ba26a418def74aaf49b66fe9a9483fdd75711960c4ef3979247c29d61` |
| `CLAUDE.md` | `39687390d02200dbb87ee33810e2f570912972ad478f07c20d6853b166e9bf5f` |

## Open

**Decided in the review: all stay as built**

1. **Done waits for consent C1**, like every other write to the cloud. If the app could not
   read the consents, Done writes nothing and shows the "Could not save" message.
2. **The card also closes when you leave Today** and come back, not only when the app opens.
3. **The day is fixed when the app opens**, as everywhere in the app. An app left open past
   the Monday when a review goes out of date shows the card until it is opened again.

**Different from the food pattern, on purpose**

- Food is emptied and read again each time Supabase announces the signed-in user, which also
  happens when the app comes back to the front. Without a connection that would have removed
  the card, so reviews follow the user's id instead.
- Food still works the old way. From reading the code, coming back without a connection hides
  the "MyFitnessPal" line until the next good read; the numbers in the log stay. Out of scope
  here, so not changed and not tested.
