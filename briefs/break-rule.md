# Break rule — sessions pause by a daily score

Written 1 Jan 2027 in chat. Rule decided by John the same day (Track W in the
workplan). Status: **ready to run after the live test of Phase 4b** (Coach
#55, merged 1 Jan), so that a fix found there does not collide with this build.

## Repos

All five: `Henna-PTapp`, `Joonatan-PTapp`, `Ville-PTapp`, `Juha-PTapp`,
`Coach-PTapp`. **This takes the `app.jsx` lock.** Clients `5.13.0-beta1` →
**`5.14.0-beta1`**; Coach `0.16.0` → **`0.17.0`**.

**The repos are public.** The rule is about one person's body. Code, tests,
comments, screenshots and the report say "score", "break", "rule exercises":
never which joint, whose, or a real score. All such words come from the
programme in the database, which chat publishes (section 7).

## 0. Goal in one paragraph

A programme may carry a rule tied to one of its daily scales. A high score puts
certain sessions and exercises on a break; the app shows it, does not count them
as missed, and opens them again by fixed conditions. Nothing is deleted or
written by the rule: it is worked out from the logged scores each time, so
correcting a score corrects everything. No rule in the programme: the app
behaves exactly as today.

## 1. The rule (John, 1 Jan 2027)

| Phase | Starts | Ends | On a break |
|---|---|---|---|
| `break` | a score of 4 | three days have passed since the **last** 4 **and** the newest score is 2 or lower. A 3 releases nothing. No score releases nothing | `breakSlots`, `breakBlocks`, and strength exercises whose `pattern` is in `patterns` |
| `ease` | the break ends | the first step is done (a rule exercise logged, or the button), **and then** a score of 2 or lower on a later day | `lastSlots`, `lastBlocks` |
| `caution` | a 3 with no break or ease running | a score of 2 or lower | `lastSlots`, `lastBlocks` |

A "yes" to the extra question counts as 4. The numbers 4, 3, 2 and 3 days are
data, not constants.

**The logic is written and tested:** `briefs/data/break-rule/break-rule.mjs` and
`break-rule.cases.mjs` (19 cases). Copy the first to `src/core/break-rule.js` in
all five repos, byte-identical, and turn the cases into the new test. You may make
it faster (section 3.3), not different.

## 2. The data: optional key `breakRule` in a programme

```json
{ "scaleId": "chk-x", "breakAt": 4, "cautionAt": 3, "releaseAt": 2, "minDays": 3,
  "breakSlots": ["run", "ski"], "breakBlocks": ["cardio/hard"],
  "patterns": ["squat", "calf"],
  "lastSlots": ["run"], "lastBlocks": [],
  "flag": { "id": "chk-x-flag", "label": "Question text?", "advice": "Shown after a yes." },
  "test": { "id": "chk-x-test", "label": "First step done",
            "options": [ { "label": "Leg workout", "value": "legs" },
                         { "label": "Incline treadmill", "value": "treadmill" } ] },
  "notes": { "break": { "cardio/zone2": "Walking only." }, "caution": {}, "ease": {} },
  "title": "Break" }
```

`program-schema.js` (shared, all five): add `breakRule` to `OPTIONAL_KEYS` and
validate it. Errors: not an object; `scaleId` is not a daily task of type `scale`;
numbers not integers or not `releaseAt < cautionAt < breakAt`; `minDays < 1`; a
slot not in `slots`; a block (`slot/key`) that does not exist, in the lists or in
`notes`; `patterns` not strings; `flag` or `test` without a string id and label, or
an id used elsewhere in the programme; a test option without label and value.

## 3. Engine (`engine.js`, shared, all five)

1. `buildSections` takes `opts.breakPhase`. For each scheduled slot, by phase, mark
   a task **`paused: true`** when the rule covers it and `isTaskDone(task, record)`
   is false. So doing it anyway, or swapping it, un-pauses it by itself.
   Add `paused: true` to a section whose countable tasks are all paused, and
   `breakNote` from `notes[phase]["slot/key"]`.
   Extra activities, daily sections and tests are never paused.
2. `countableTasks` and the counting in `buildHistoryRows` leave paused tasks out:
   not done, not missed.
3. `buildHistoryRows(log, overrides, program, { scoreLog })`: the phase of each day
   comes from the rule in the programme **in force on that day** and from **all**
   scores up to it in `scoreLog` (default: `log`). Work the phases out in one pass
   per rule, not from the start for every row.
   **Trap:** Coach's `adherence.js` calls it once per programme version with only
   that version's days. Without `scoreLog` a break that began under the previous
   version would be lost. Pass the person's full log there.
4. A rule exercise = an exercise in the day's programme whose `pattern` is in
   `patterns`. Swaps (`id::slug`) never count as one.
5. Unchanged on purpose: `isTrainingDay`, nutrition variants, weekly cardio
   minutes, step auto-tick, skip days, wearable matching.

## 4. Client app (`app.jsx`, byte-identical in the four)

1. **Banner** at the top of Today and Train while the phase is not `none`: the
   rule's `title` and one plain sentence.
   - break: "On a break until at least {weekday day month}, and until you log
     {releaseAt} or lower." After the date has passed: "Opens when you log
     {releaseAt} or lower."
   - ease: "{names of the last slots} open after the first step and a score of
     {releaseAt} or lower the next day." with the `test` options as buttons (stored
     in `choices[test.id]`, tap again to undo). If done: "First step done {date}."
   - caution: "{names of the last slots} are off until you log {releaseAt} or
     lower."
2. **Scale card:** at `cautionAt` or above, the `flag` question with Yes / No under
   the buttons (`choices[flag.id]`). After Yes, show `advice`.
3. **Paused session** (run, ski …): title, a "On a break" badge, `breakNote` if
   any, collapsed. It can still be opened and logged, and then counts as normal.
4. **Paused strength exercise:** badge "On a break", muted, set boxes hidden behind
   "Do it anyway". **Choose a replacement** opens the existing swap box. There the
   standard variants of the same pattern are **not** offered (they are the same
   kind of movement); typing and known names work as today. John picks the
   replacement himself: the app suggests none. He often replaces with a walk or an
   upper-body movement.
5. "All" and the Train counter skip paused tasks.
6. `breakNote` also shows on a session that is not paused.
7. **Other days:** a past day uses the scores up to that day. A future day shows a
   break only if it is before the earliest release date. Same label in the
   Calendar's day panel; no other Calendar change.
8. Signed out and offline must work: everything comes from the local log.
9. While in the file: remove "the link opens in Safari instead of here" from the
   sign-in text. The email holds only a code.

## 5. Coach

Copies of the shared files, `scoreLog` in `adherence.js`, and the same full log in
`progress.js`. In the Training log a paused, not done session reads "on a break"
instead of missed. The editor passes `breakRule` through untouched, and retiring a
block the rule names must give a readable error at Check, not a crash.

### 5b. Step target: free to change (John, 1 Jan 2027)

Small Coach fix in the same build. `validate-program.js` compares task names to
catch a reused id, and the step target is part of the name. So once a client has
logged steps, 8,000 → 7,500 or 12,500 is blocked, while 10,000 passes. When the
task has `auto` with the **same `source`** before and after, it is the same task:
skip the name comparison. Everything else stays as strict as today, including a
step task that turns into something else. Checks: 8,000 → 1, 7,500, 12,500 and
30,000 pass with logged steps; the same id without `auto`, or with another
source, is compared by name as before.

## 6. Gates

1. New `test-break-rule.mjs` in all five: the 19 cases, and
   - a programme without the rule: `buildSections` and `buildHistoryRows` give
     deep-equal results to `main` for every fixture programme and day;
   - a paused exercise leaves the percentage alone; swapped, or done anyway, it
     counts once;
   - a break that started under the previous programme version still holds;
   - days before the version that carries the rule keep their old percentage;
   - correcting a 4 to a 2 restores the day.
2. In the clients, on the real app in the browser style of `test-swap-last.mjs`:
   banner per phase, question and advice, hidden sets and "Do it anyway",
   replacement without same-pattern variants, first-step button and its undo.
3. Every `test-*.mjs` and `verify-*.mjs` in each repo, then the build. Browser
   gates one repo at a time. Add the new test to `CLAUDE.md` in the four.
4. Report: gate lines, hashes of every shared file, screenshots at 390 px with a
   made-up programme and neutral texts.

## 7. Order of deployment

1. The live test of Phase 4b is done. Then John merges this brief and starts the session.
2. Chat reviews. John merges **Henna → Joonatan → Ville → Juha → Coach**. Nothing
   changes for anyone yet, because no programme has the rule.
3. Chat prepares John's new programme version with the rule (forward-only by date),
   shows it, and publishes it on his go. Nobody else's programme gets it.
4. John checks one score of each kind in his own app.

## 8. Stop rules (beyond the README)

- Any change in result for a programme without `breakRule` → stop and report.
- Any need to write to the log or overrides from the rule → stop and report.
- A case in section 1 that the 19 cases do not settle → stop and ask.

## 9. Out of scope

Editing the rule in Coach, clients' own rules, notifications, predictions, and
changing sessions or load by the score.
