// Tests for the exercise-ID permanence validator.
// Run: node verify-validator.mjs
//
// Self-contained on purpose. Unlike the one-off Phase 3 regression, this one
// keeps working after deployment: the fixtures are declared here rather than
// compared against a previous copy of the code.

import {
  validateProgramEdit,
  collectProgramIds,
  collectLoggedIds,
  nameSimilarity,
} from "./src/core/validate-program.js";
import { validate as validateSchema } from "./src/core/program-schema.js";
import { readFileSync } from "node:fs";

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got      ${JSON.stringify(actual)}\n        expected ${JSON.stringify(expected)}`}`);
}
const codes = (r) => r.findings.map((f) => `${f.severity}:${f.code}:${f.id}`).sort();
const has = (r, code, id) => r.findings.some((f) => f.code === code && f.id === id);

// A program shaped like the real ones: nested blocks, daily sections, testing.
const base = {
  blocks: {
    legs: { label: "Legs", exercises: [
      { id: "lg-1", name: "Back Squat", presc: "4×6–10" },
      { id: "lg-3", name: "Bulgarian Split Squat", presc: "3×10–12" },
    ] },
  },
  daily: [
    { key: "check", tasks: [
      { id: "chk-water", name: "Drink 3 L water" },
      { id: "chk-weigh", name: "Morning weigh-in", type: "number" },
    ] },
  ],
  testing: { items: [{ id: "inbody", label: "InBody", tasks: [{ id: "test-smm", name: "SMM" }] }] },
};

const clone = (o) => JSON.parse(JSON.stringify(o));
const history = ["lg-1", "lg-3", "chk-water", "chk-weigh"];

console.log("--- collection ---");
check("finds IDs at every depth", collectProgramIds(base).size, 6);
check("logged IDs strip substitution slugs", Array.from(collectLoggedIds([
  { done: { "lg-1": true }, loads: { "lg-3::hack-squat": [{ w: 60, r: 8 }] }, subs: { "lg-3": { name: "Hack squat" } } },
])).sort(), ["lg-1", "lg-3"]);
check("empty history is not an error", collectLoggedIds(null).size, 0);
check("malformed payloads are skipped", collectLoggedIds([null, 5, { done: null }]).size, 0);

console.log("\n--- the corruption case: reuse of a logged ID ---");
const reuse = clone(base);
reuse.blocks.legs.exercises[1].name = "Leg Press";
const rReuse = validateProgramEdit(base, reuse, history);
check("blocks", rReuse.ok, false);
check("names the offending ID", rReuse.blocking.map((f) => f.id), ["lg-3"]);
check("with the right code", rReuse.blocking[0].code, "reuse-logged");

console.log("\n--- same reuse, but nothing logged under that ID ---");
const rUnlogged = validateProgramEdit(base, reuse, ["lg-1"]);
check("does not block", rUnlogged.ok, true);
check("still warns", has(rUnlogged, "reuse-unlogged", "lg-3"), true);

console.log("\n--- editing a target is not reuse ---");
const retarget = clone(base);
retarget.daily[0].tasks[0].name = "Drink 2 L water";
const rRetarget = validateProgramEdit(base, retarget, history);
check("does not block", rRetarget.ok, true);
check("treated as a rename, not a warning", codes(rRetarget).filter((c) => !c.startsWith("info")), []);

console.log("\n--- a movement reference makes it exact ---");
const withMove = clone(base);
withMove.blocks.legs.exercises[0].movement = "back-squat";
const sameMoveRenamed = clone(withMove);
sameMoveRenamed.blocks.legs.exercises[0].name = "Barbell Back Squat (high bar)";
const rSame = validateProgramEdit(withMove, sameMoveRenamed, history);
check("renaming with the movement unchanged is fine", rSame.ok, true);
check("and not even a warning", rSame.summary.warn, 0);

const movedOn = clone(withMove);
movedOn.blocks.legs.exercises[0].movement = "leg-press";
movedOn.blocks.legs.exercises[0].name = "Back Squat"; // name deliberately unchanged
const rMoved = validateProgramEdit(withMove, movedOn, history);
check("a changed movement blocks even when the name is identical", rMoved.ok, false);
check("which name-matching alone would have missed", has(rMoved, "reuse-logged", "lg-1"), true);

console.log("\n--- removal ---");
const removed = clone(base);
removed.blocks.legs.exercises.pop(); // drops lg-3, which has history
const rRemoved = validateProgramEdit(base, removed, history);
check("does not block", rRemoved.ok, true);
check("warns that history loses its label", has(rRemoved, "removed-logged", "lg-3"), true);

const removedUnlogged = clone(base);
removedUnlogged.blocks.legs.exercises.pop();
const rRemovedClean = validateProgramEdit(base, removedUnlogged, ["lg-1"]);
check("removing an unlogged ID is info only", rRemovedClean.summary.warn, 0);

console.log("\n--- duplicate IDs in the proposed program ---");
const dupe = clone(base);
dupe.blocks.legs.exercises.push({ id: "lg-1", name: "Front Squat" });
const rDupe = validateProgramEdit(base, dupe, history);
check("two meanings under one ID blocks", rDupe.ok, false);
check("reports duplicate-id", has(rDupe, "duplicate-id", "lg-1"), true);

// The live programs do this legitimately 27 times: one exercise listed in two
// blocks, and nutrition tasks declared in both day-type variants.
const repeated = clone(base);
repeated.blocks.upper = { label: "Upper", exercises: [{ id: "lg-1", name: "Back Squat", presc: "4×6–10" }] };
const rRepeat = validateProgramEdit(base, repeated, history);
check("the same exercise in two blocks is fine", rRepeat.ok, true);
check("and raises nothing at all", rRepeat.findings.filter((f) => f.code === "duplicate-id").length, 0);

const repeatedDiff = clone(repeated);
repeatedDiff.blocks.upper.exercises[0].movement = "front-squat";
repeatedDiff.blocks.legs.exercises[0].movement = "back-squat";
check("but conflicting movement refs under one ID still block",
  validateProgramEdit(base, repeatedDiff, history).ok, false);

console.log("\n--- additions, orphans, and the no-op case ---");
const added = clone(base);
added.blocks.legs.exercises.push({ id: "lg-9", name: "Leg Extension" });
check("a new ID is info", validateProgramEdit(base, added, history).summary.block, 0);
check("history with no program entry is flagged as orphan",
  has(validateProgramEdit(base, base, [...history, "ghost-1"]), "orphan", "ghost-1"), true);
const rNoop = validateProgramEdit(base, clone(base), history);
check("an unchanged program produces nothing at all", rNoop.findings.length, 0);
check("and is ok", rNoop.ok, true);

console.log("\n--- similarity behaviour it depends on ---");
check("unrelated movements score low", nameSimilarity("Incline dumbbell press", "Front or goblet squat") < 0.5, true);
check("a reworded target scores high", nameSimilarity("Drink 3 L water", "Drink 2 L water") >= 0.5, true);
check("case and punctuation ignored", nameSimilarity("Cat–Cow → thoracic rotation", "cat cow thoracic rotation"), 1);

console.log("\n--- Phase 4: the three programView definitions, merged into the fixture rows ---");
// fixtures/programs.json is stale (it lacks joonatan-2026-09-29, juha-2026-09-29
// and juha-2026-10), so each definition is merged into the newest row the fixture
// has for that client: henna-2026-09, joonatan-2026-09, juha-2026-09-23. The
// definitions are the files chat writes to the database after deploy.
{
  const rows = JSON.parse(readFileSync("fixtures/programs.json", "utf8"));
  const rowFor = { henna: "henna-2026-09", joonatan: "joonatan-2026-09", juha: "juha-2026-09-23" };
  for (const [client, rowId] of Object.entries(rowFor)) {
    const row = rows.find((r) => r.id === rowId);
    const pv = JSON.parse(readFileSync(`briefs/data/phase4/${client}-programview.json`, "utf8"));
    const merged = { ...clone(row.definition), programView: pv };
    const bare = validateSchema(row.definition);
    const withView = validateSchema(merged);
    check(`${client} (${rowId}): schema accepts the definition, 0 errors`, withView.errors, []);
    check(`${client}: no new schema warnings`, withView.warnings.filter((w) => !bare.warnings.includes(w)), []);
    const edit = validateProgramEdit(row.definition, merged, []);
    check(`${client}: ID-permanence validator is happy (nothing blocks, nothing changes)`, [edit.ok, edit.findings.length], [true, 0]);
  }
}

console.log("\n--- Step 9 polish: every fixture row (all live versions) validates under program-schema.js ---");
{
  const rows = JSON.parse(readFileSync("fixtures/programs.json", "utf8"));
  check("fixture holds all 11 live versions", rows.length, 11);
  for (const row of rows) {
    check(`${row.id}: 0 schema errors`, validateSchema(row.definition).errors, []);
  }
}

console.log("\n--- A step target is free to change once steps are logged (1 Jan 2027) ---");
{
  const steps = (n) => `Walk ${n.toLocaleString("en-US")} steps`;
  const prog = (...tasks) => ({ blocks: {}, daily: [{ key: "check", tasks }] });
  const task = (n, source = "steps") => ({ id: "walk", name: steps(n), ...(source ? { auto: { source, min: n } } : {}) });
  const edit = (a, b) => validateProgramEdit(prog(...[].concat(a)), prog(...[].concat(b)), ["walk"]);
  for (const n of [1, 7500, 12500, 30000]) {
    const r = edit(task(8000), task(n));
    check(`8,000 -> ${n}: passes, and the change is still listed`, [r.ok, codes(r)], [true, ["info:renamed:walk"]]);
  }
  const blocked = (r) => r.blocking.map((f) => f.code);
  check("the same id without auto is compared by name", blocked(edit(task(8000), task(12500, null))), ["reuse-logged"]);
  check("auto added to a task that had none is compared by name", blocked(edit(task(8000, null), task(12500))), ["reuse-logged"]);
  check("neither has auto: compared by name", blocked(edit(task(8000, null), task(12500, null))), ["reuse-logged"]);
  check("another source is compared by name", blocked(edit(task(8000), task(12500, "other"))), ["reuse-logged"]);
  check("a step task that turns into something else is blocked", blocked(edit(task(8000), { id: "walk", name: "Morning stretch" })), ["reuse-logged"]);
  check("two declarations with different targets are blocked as before", blocked(edit(task(8000), [task(8000), task(12500)])), ["duplicate-id"]);
  check("one of two declarations without auto: compared by name", edit([task(8000), { id: "walk", name: steps(8000) }], task(12500)).ok, false);
}

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED"}`);
process.exit(failures === 0 ? 0 : 1);
