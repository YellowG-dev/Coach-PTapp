# Step 10 · Phase 4b — First programme for a new client

Written 1 Jan 2027 in chat. Status: **ready to run** once this PR is merged.

## Repo

`Coach-PTapp` only. No client repo is touched, so **no `app.jsx` lock**. Start
from `main` after this brief's PR is merged. Coach is `0.15.5` there; this work
makes it **`0.16.0`**.

## 0. Goal in one paragraph

John opens a new client who has no programme, sees a start panel with the
session types from the intake already ticked, chooses daily checks, builds the
sessions in the normal editor and publishes. No JSON. Today the editor only says
"This client has no programme version at all."

## 1. Decisions (John, 1 Jan 2027)

1. **Blank start**, with the intake's session types pre-ticked. No copying from
   another client.
2. **Daily checks he can tick:** weight, sleep, steps, energy, pain, alcohol.
   Notes is always included. Each is pre-ticked when the intake asked for it.
3. **Program tab:** the week and the sessions fill in by themselves, plus **one
   text box** for goals and limits. Mobility, nutrition targets and free editing
   of the Program tab are **Phase 4c**.

Settled in chat while writing, because the code needed an answer: sections C3,
D, E and F below. They are decided; do not reopen them.

## 2. What chat verified on the real code (1 Jan, Coach 0.15.5)

- A programme built with the editor's own functions plus the data in section 4
  passes `preflight` with 0 errors and 0 warnings, and `buildSections` gives the
  expected day with the four watch fields as result fields.
- **`preflight` accepts a programme with no sessions at all** (a slot is enough).
- **A name like "Päivi" gives the permanent row id `p-ivi-2027-01`**, because
  `slugify` and `nextProgramRowId` drop letters with marks.
- **A programme that only starts in the future cannot be edited:** `startDraft`
  says none is in force.
- `loadDraft` refuses a draft whose `baseId` is not a string, so a first draft
  saved with `null` would be lost.
- **Postgres `jsonb` reorders object keys.** A definition read back from the
  database is not equal to the one sent when compared with `JSON.stringify`.
  Compare by content, not by key order. Array order is kept.
- The client app shows its *compiled* Program tab when a definition has no
  `programView`. So every first programme must carry one.

## 3. Scope

### A — Model: new `src/core/first-programme.js`

Pure functions, no React, no Supabase, like `editor.js`. Nothing mutates its
input.

1. `FIRST_BASE = "(first)"` — the `baseId` of a first draft. Brackets cannot
   occur in a row id, so it never collides.
2. `familyId(name, rows)` → the definition's `id`: fold marks
   (`normalize("NFD")`, drop U+0300–U+036F), then `slugify`; empty → `client`;
   if any visible row's `definition.id` has it already, `-2`, `-3`, …
   Put the folding **inside `slugify`** in `editor.js`, so exercise and block ids
   get it too. Results for plain a–z names must not change.
3. `blankProgramme({ id, clientName, slots })` → `schemaVersion: 2`, the given
   slots through `addStandardSlot` in catalogue order, `schedule` with weeks `A`
   and `B` and days `"0"`–`"6"` as `{}`, `restLabel: "Rest Day"`, daily checks
   with Notes only, `tracking` with empty lists. When any slot counts as cardio:
   `useStandardCardioTypes`, `setHrZones(standardHrZones())`,
   `usesHeartRate: true`. No deload keys.
4. `intakeStart(answers, tomorrow)` → `{ slots, otherSport, checks, when, days,
   dailyScale, wantsNutrition }`. Uses `cleanAnswers`. `slots` = `types` without
   `other`. `when` = `start` if it is tomorrow or later, else tomorrow. `checks`
   from `track` only. `dailyScale` and `otherSport` are free text: **shown as a
   hint, never copied into the draft automatically.**
5. `setDailyChecks(def, state)` / `readDailyChecks(def)` — section 4.
6. `setProgramText(def, text)` / `readProgramText(def)` / `refreshProgramTab(def)`
   — section 5.
7. `firstProgrammeProblems(def)` → list of texts, section E.

### B — The start panel (`editor.jsx`)

Shown instead of the "no programme version" message when the client has **no
versions at all** and no saved draft.

- Title "First programme for {name}". Tick boxes for the eight standard slots
  from `STANDARD_SLOTS`, pre-ticked from a **submitted** intake. No intake, or
  not yet submitted: nothing ticked, and the panel says so.
- If `otherSport`: "Also asked for: {text}. Add it as a custom slot in the
  editor."
- Daily checks (section 4), pre-ticked from `track`. If `dailyScale`: show the
  client's own words next to the scales. If `wantsNutrition`: "Nutrition targets
  are not available here yet."
- Effective date, pre-filled from `when`.
- Button **Start**, disabled until at least one slot is ticked. It opens the
  normal `Workspace` with the draft and that date.
- `current.baseName` reads "First programme". Blocks in a first draft are not
  marked as "changed"; everything is new.

Inside the Workspace, for every client whose intake is **submitted and open**:
a closed `<details>` "Intake answers" above the board, reusing `Answers` from
`intake-coach.jsx` (export it), and one line "Can train: Mon, Wed, Sat" from
`days`. Text only, never HTML.

### C — Draft storage

1. A first draft is saved on every change with `baseId: FIRST_BASE`. Today's
   effect returns early when no base row is found; a first draft has none.
2. On return: Resume / Discard as today. If someone published meanwhile, the
   first draft is stale, as today.
3. **If the client has no versions but a saved draft was made on one** (John
   deleted it in the Versions tab to correct it before it started), the draft can
   be resumed as a first draft.
4. The draft sits in John's browser and the text box may hold injury details. So:
   - one muted line under the box: "Saved only in this browser until you publish
     or discard.";
   - after a **successful** `loadAll`, remove `coachDraft_<id>` for anyone no
     longer on the roster, and for a client whose C1 has ended (`consentState`:
     `C1` is `"none"` and `detail.C1.ended_at` is set).
     Never after a failed load or a failed consents read, and never for a client
     who has only paused sharing.

### D — A programme that starts later

`startDraft` keeps its behaviour and its tests. Add a wrapper the editor uses:
when nothing is in force on the date but the client has a version, base the draft
on the **newest** version and show "Starts {date}" instead of "in force from".
The existing forward-only rule still applies to the new date. Add to the editor's
info text: "To change it from the same date: edit here, delete the version in
Versions, then come back and resume the draft." (C3 makes that work.)

### E — No empty first programme (`publish.js`)

In `preflight`, **only when the client has no versions**, add
`firstProgrammeProblems` to `blocking`. Both publishing routes then get it.

- Week A or B without any session → "Week B has no sessions. Use “Make Week B
  same as A”." (and the same for A, the other way round)
- A scheduled session without exercises → "{label} is in the week but has no
  exercises."

A live session without exercises that is not in the schedule → a warning.
Chat tried the week rule on a copy: `verify-publish`, `verify-editor`, `verify`
and `verify-validator` still passed unchanged.

### F — Watch result fields

A new Run session has no fields for distance, duration or heart rate; today each
is added and linked by hand. In `BlockEditor`, for a cardio slot whose block has
none of the four `*TaskId` fields: button **Add watch fields**.

It adds `<slot>-dist`, `<slot>-dur`, `<slot>-hr-avg`, `<slot>-hr-max` with exactly
the names, units and `presc` of `skiBlock` in `program-schema.js`, and links them
in `block.cardio`. If the block has no ordinary exercise, it first adds one named
after the block, because that is the item the client ticks. Two blocks of the same
slot share the ids, as the Ski blocks do. If an id exists in any version of this
client with **another** name or type: throw with a readable text, change nothing.

### G — Change list and wording

- `diffDefinitions`: with an empty base it must list everything. Add lines for
  what it does not show today: "Session type added: Run", "Daily checks: added
  Weight, Notes" / "removed …" / "changed …", "Program tab text changed". **Never
  print the text itself or the pain scale's name** in the list.
- For a first programme replace "Publishing changes {name}'s app." with
  "Publishing saves {name}'s first programme. They see it once their app is set
  up." The success text must not say that days were re-scored.
- The intake warning, its tick box and the last check before the insert
  (`useIntakeGate`) work as they do today. Do not change them.

## 4. Daily checks

One section, always written whole: `{ key: "check", cat: "check", title: "Daily
Check", tasks }`, in this order. Ids are permanent and, except energy and pain,
the same as in the live programmes.

| Tick | Task | `tracking` |
|---|---|---|
| Weight | `{ id: "chk-weigh", name: "Morning weigh-in", type: "number", unit: "kg", presc: "7-day rolling avg" }` | numbers: `{ id, label: "Bodyweight", unit: "kg", chart: true, rolling: 7 }` |
| Sleep | `{ id: "chk-sleep", name: "Sleep", type: "number", unit: "h", presc: "Hours slept last night" }` | numbers: `{ id, label: "Sleep", unit: "h", chart: true, rolling: 7 }` |
| Steps + target N | `{ id: "chk-walk", name: "Walk 8,000 steps", presc: "Daily step target", auto: { source: "steps", min: 8000 } }` | rates: `{ id, label: "Step target", rolling: 7 }` |
| Energy | `{ id: "chk-energy", name: "Energy today", type: "scale", presc: "1 = wiped out · 5 = great", scale: [1,2,3,4,5] }` | scales: `{ id, label: "Energy", max: 5, chart: true, rolling: 7 }` |
| Pain + name | `{ id: "chk-pain", name: <John's text>, type: "scale", presc: "1 = none · 5 = severe", scale: [1,2,3,4,5] }` | scales: `{ id, label: <same text>, max: 5, chart: true, rolling: 7 }` |
| Alcohol | the `chk-alcohol` choice task below | numbers: `{ id: "chk-alc-units", label: "Alcohol", unit: "units", chart: true, rollingTotal: 7 }` + line |
| Notes (always) | `{ id: "chk-notes", name: "Notes", type: "notes", presc: "Optional — how the day felt" }` | — |

```json
{ "id": "chk-alcohol", "name": "Alcohol", "type": "choice",
  "presc": "1 unit = 1 beer · 12 cl wine · 4 cl spirits",
  "countId": "chk-alc-units", "countUnit": "units", "countLabel": "How many?",
  "zeroOption": "none",
  "options": [ { "zero": true, "label": "None", "value": "none" },
    { "label": "Wine", "value": "wine" }, { "label": "Beer", "value": "beer" },
    { "label": "Other", "value": "other" } ] }
```

- **Steps** needs a whole number of 1 or more; no default, John types it. The
  name shows it with a thousands comma.
- **Pain** needs a name; ticked without one blocks Start and Check.
- **Alcohol line:** a select "Chart line": none (default), 14 units (men), 7
  units (women). It writes `reference` and `referenceLabel: "14 units/wk — THL
  moderate-risk level for men"` or `"7 units/wk — THL moderate-risk level for
  women"`. The live programmes have 14 because both are men's.
- Un-ticking removes the task and its `tracking` entry, nothing else.

**Also after the first publish, but never on hand-made programmes.** Show the
Daily checks box in the editor only when the panel could have written what is
there: `readDailyChecks(def)` gives a state, and `setDailyChecks(def, state)`
equals `def` **by content** (section 2, `jsonb`). Otherwise show "Daily checks in
this programme are edited by hand." All four live programmes must land there.

New exercises must not take a daily check's id: pass the draft's daily ids to
`addNewExercise` in `takenIds`.

## 5. Program tab

`programView` is generated:

1. Only when there is text: `{ title: "Goals and limits", color: "accent",
   defaultOpen: true, body: [one paragraph per non-empty line] }`
2. `{ title: "The week", color: "accent", defaultOpen: true, body: [week A] }`; if
   week B differs: heading "Week A", week A, heading "Week B", week B.
3. Per slot with at least one live block that has exercises: `{ title: <slot
   label>, color: "cat:<slot>", body: [{ type: "exercises", group, keys: <live
   keys>, groupByBlock: true, excludeTyped: true }] }`

- The text box: "Goals and limits (the client sees this)", multi-line, with
  "Write the injury limits that matter for training here: publishing deletes the
  intake answers."
- After **every** edit the tab is regenerated, so a renamed or retired block never
  leaves an old reference (`program-schema.js` rejects a key that is gone).
- Same rule as daily checks: only when `refreshProgramTab(def)` equals what was
  there before the edit, by content. A hand-written tab passes through untouched,
  as today, and the box is replaced by "The Program tab in this programme is
  edited by hand."

## 6. Out of scope

- Phase 4c: mobility, nutrition targets, testing, extra charts, free Program tab
  editing, daily checks for the four existing clients.
- Creating the client's app (Phase 5).
- `program-schema.js`, `engine.js`, `cardio.js`, `dates.js`, `garmin.js` (shared
  by all five repos: **do not edit**), `consent.js`, `intake-questions.js`,
  `supabase/`, the SQL, client repos.

## 7. Version and gates

1. `COACH_VERSION` `0.16.0`; the `?v=` in `index.html` and `intake.html`.
2. New `verify-first-programme.mjs` (model, no browser), at least:
   - Päivi → `paivi`; taken → `paivi-2`; a name without a–z → `client`; `slugify`
     unchanged for every exercise name in `fixtures/programs.json`;
   - each check alone and all together → `validate` 0 errors, 0 warnings;
   - read → write is equal by content **after sorting every object's keys
     differently** (the `jsonb` case), for daily checks and Program tab;
   - every fixture programme is "edited by hand" for both, and after an unrelated
     edit its `daily`, `tracking` and `programView` are deep-equal to before;
   - retiring and renaming a block in a generated tab → still validates;
   - week A only, week B only, an empty scheduled session → blocked for a first
     programme, **not** for a client with versions;
   - watch fields: day shows one tick and four result fields; second block shares
     the ids; a clash throws and changes nothing.
3. New `verify-first-programme-browser.mjs`, in the style of
   `verify-intake-coach.mjs`, with made-up answers:
   - new client, submitted intake → ticked types and checks → Start → add session
     and exercise → schedule → copy week → Check → tick "copied" → Publish → one
     insert with the expected row;
   - Publish stays disabled until the box is ticked; newer answers stop it;
   - reload mid-way → Resume restores the draft; Discard removes it;
   - no intake → nothing ticked, still works;
   - published with a future date → the editor opens it; deleted in Versions →
     the saved draft resumes;
   - C1 ended → the draft is gone; failed consents read, or sharing only paused →
     it is still there;
   - an intake answer containing `<b>` shows as text; no intake answer is in
     storage, URL or console unless John typed it in the draft.
4. Existing tests stay as they are. If one has to change, say which and why in the
   report.
5. Every `test-*.mjs` and `verify*.mjs` in the repo root, `verify-render.mjs` as
   its header says, then `npm run build`. All must end without failures. Browser
   gates one at a time: they use fixed waits and fail under load. Restore
   `package-lock.json` if `npm install` touched it.

Report: screenshots at 1366 px of the start panel, the workspace with daily checks
and text box, and the publish panel with its warning. Made-up data only.

## 8. Stop rules (beyond the README)

- Any need to change a shared file (section 6) → stop and report.
- Any path that changes `daily`, `tracking` or `programView` of an existing
  programme without John editing it there → stop and report.
- Real names, answers or health details in code, tests, fixtures or the report →
  never. The repo is public.

## 9. After the merge

Chat and John do **one live run** with a test address of John's (a Gmail `+testi`
alias): invite, short intake, first programme, publish, check that the answers are
gone and the row reads back with the boxes still editable, then remove the test
account. Not optional: the tests use a fake database, which does not reorder keys
or enforce permissions.
