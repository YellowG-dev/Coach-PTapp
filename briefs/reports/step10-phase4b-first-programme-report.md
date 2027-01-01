# Step 10 · Phase 4b — First programme for a new client · report

Run 1 Jan 2027, cloud session, branch `claude/nice-ramanujan-39l6ex`. Coach only.

## Result

**Done.** All of §3 A–G is built and every gate passes. Supabase was not touched, no
shared file was changed, and nothing is merged. **The live run (§9) is still needed:**
the tests use a fake server and cannot see table permissions.

One question for John: changing a step target later can be blocked (first point under
**Open**).

## Changes

| File | Why |
|---|---|
| `src/core/first-programme.js` (new) | A, §4, §5. The model: blank programme, intake start, daily checks, Program tab, problems and warnings. |
| `src/core/editor.js` | `slugify` folds marks (A2); `openDraft` (D); `addWatchFields` (F), names and units read from the Ski blocks in `program-schema.js`; new change lines (G); `pruneDrafts` (C4); a saved draft can carry its date. |
| `src/core/publish.js` | E. The first-programme checks, only when the client has no versions. |
| `src/editor.jsx` | B, C, D, F. Start panel, Daily checks and Program tab boxes, "Intake answers", "Add watch fields", first drafts saved and resumed. |
| `src/app.jsx` | C4: old drafts removed after a successful load. G: wording for a first programme that is pasted in. |
| `src/check-result.jsx` | G. The shared wording. |
| `src/intake-coach.jsx` | `Answers` and `isSubmitted` exported. The intake gate is unchanged. |
| `src/config.jsx`, `index.html`, `intake.html` | `0.16.0`. |
| `verify-first-programme.mjs`, `verify-first-programme-browser.mjs` (new) | §7. 37 and 17 checks. |
| `verify-intake-coach.mjs` | **Existing test changed**, see below. |
| `bundle.js`, `styles.css` | Build output. |

**The existing test that changed:** `verify-intake-coach.mjs` expected "This client has no
programme version at all." on the Programme tab of a new client. §3 B replaces that
message, so it now expects "First programme for Uuno". One comment there was reworded.

The model gate was also run against four deliberate faults (key order compared, a
hand-written tab overwritten, a generated tab not refreshed, the empty-week check
broken). Each fault failed at least one check.

## Screenshots (1366 px, made-up data)

- [Start panel](step10-phase4b/1-start-panel.png)
- [Workspace with daily checks and text box](step10-phase4b/2-workspace.png)
- [Publish panel with its warning](step10-phase4b/3-publish-panel.png)

## Behaviour the brief left open

- The chosen date is saved with a first draft, and with a draft of a version that has not
  started. Resume restores it if it is still tomorrow or later.
- A version that has not started opens with its own start date. Check then says the date
  is taken, until the version is deleted in Versions.
- Steps without a target, or pain without a name, stay out of the draft and block Start
  and Check.
- If the intakes could not be loaded, the start panel says that instead of "no intake".
- If both weeks are empty, both messages from §3 E show, each pointing at the other week.
- "Edited by hand" is strict: any extra daily section or tracking entry counts.

## Gates

```
test-client-invite.mjs: 13 passed, 0 failed
test-garmin-sync.mjs: ALL PASSED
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
verify-first-programme-browser.mjs: 17 passed, 0 failed
verify-first-programme.mjs: 37 passed, 0 failed
verify-intake-coach.mjs: 18 passed, 0 failed
verify-intake-page.mjs: 21 passed, 0 failed
verify-intake.mjs: 17 passed, 0 failed
verify-logweek.mjs: verify-logweek: 84 passed, 0 failed
verify-overview.mjs: verify-overview: 120 passed, 0 failed
verify-progress.mjs: verify-progress: 45 passed, 0 failed
verify-publish.mjs: 31/31 checks passed.
verify-recovery.mjs: verify-recovery: 14 passed, 0 failed
verify-render.mjs: All render checks passed.
verify-sign-in.mjs: 7 passed, 0 failed
verify-ski-slot.mjs: 13 passed, 0 failed
verify-validator.mjs: ALL CHECKS PASSED
verify.mjs: ALL CHECKS PASSED
npm run build: done, no errors
```

- `test-garmin-sync.mjs` needs two packages that are not in `package.json`. They were
  installed with `--no-save`; `package-lock.json` is unchanged.
- The browser gates ran one at a time. `verify-browser.mjs` and
  `verify-browser-overview.mjs` overwrite the screenshots of older reports; those were
  restored.
- While it was being written, the new browser gate failed two checks in repeated runs. The
  cause was in the test: its copy step picked the week of the start date, but the table it
  fills always starts on Week A, so an empty week was copied over the full one. The app
  blocked that correctly. The test was corrected and no app code changed for it.

## Hashes

Files that must be identical across repos (`program-schema.js`, `engine.js`, `cardio.js`,
`dates.js`, `garmin.js`): **none changed.**

## Open

1. **Question for John: should a step target be free to change once the client has logged
   steps?** The existing rule that an id keeps its meaning compares task names, and the
   target is part of the name. Tested: 7,500 → 8,000 and 8,000 → 12,500 are blocked;
   8,000 → 10,000, 6,000 → 8,000 and 10,000 → 7,000 pass. Giving a logged pain check a
   different name is blocked too. It fails safe, so nothing was changed. Possible fixes: a
   `movement` reference on these tasks, or a rule in `validate-program.js`.
2. **Deleting a version that has not started, without editing it first, leaves no draft to
   resume.** The info text says to edit first. Nothing stops John from deleting it directly.
3. **Adding a cardio slot later to a programme that started without one** does not set
   zones, cardio types or `usesHeartRate`. That is how the editor already worked. Zones and
   types have their "Use standard…" buttons; `usesHeartRate` has no control.
4. **The live run in §9**, with chat and a test address.
