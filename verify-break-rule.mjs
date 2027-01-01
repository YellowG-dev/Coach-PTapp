// verify-break-rule.mjs — the break rule on Coach's side (briefs/break-rule.md).
// Run: node verify-break-rule.mjs  — MUST end "0 failed".
// The rule itself is tested in test-break-rule.mjs, the same file as in the
// client repos. Here: adherence, progress, Training log, editor, Check.
// Made-up programme and scores only.
import assert from "assert";
import { buildPersonAdherence, groupPrograms, indexByDay } from "./src/core/adherence.js";
import { buildHistoryRows, dateKey } from "./src/core/engine.js";
import { trendRowsFor } from "./src/core/progress.js";
import { logWeek, dayDetail } from "./src/core/logweek.js";
import { startDraft, setBlockField, addBlock, retireBlock, restoreBlock, diffDefinitions } from "./src/core/editor.js";
import { preflight } from "./src/core/publish.js";

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; } catch (e) { failed += 1; console.log("FAIL", name, "—", e.message.split("\n").slice(0, 6).join(" ")); }
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const J = (d) => "2027-01-" + d;

const ex = (id, pattern) => ({ id, name: "Exercise " + id, pattern, presc: "3x8", sets: 3 });
const session = (id, label) => ({ label, exercises: [{ id, name: label, presc: "" }] });
const blocks = {
  strength: { a: { label: "Workout A", exercises: [ex("one", "squat"), ex("two", "calf"), ex("three", "push")] } },
  cardio: { hard: session("hard", "Hard ride"), zone2: session("z2", "Zone two") },
};
const day = { strength: "a", cardio: "hard" };
const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, day]));
const PLAIN = {
  id: "made-up", clientName: "Made Up", slots: ["strength", "cardio"], blocks, schedule: { A: week, B: week },
  slotMeta: { strength: { label: "Strength", color: "#112233" }, cardio: { label: "Cardio", color: "#332211" } },
  slotOptions: {
    strength: [{ value: "a", label: "A" }, { value: null, label: "None" }],
    cardio: [{ value: "hard", label: "Hard" }, { value: "zone2", label: "Zone two" }, { value: null, label: "None" }],
  },
  tracking: { scales: [{ id: "s", label: "Score", max: 5 }] },
  daily: [{ key: "check", cat: "check", title: "Checks", tasks: [{ id: "s", name: "Score", type: "scale", scale: [1, 2, 3, 4, 5], presc: "" }] }],
};
const RULED = { ...clone(PLAIN), breakRule: {
  scaleId: "s", breakAt: 4, cautionAt: 3, releaseAt: 2, minDays: 3,
  breakSlots: [], breakBlocks: ["cardio/hard"], patterns: ["squat", "calf"], lastSlots: [], lastBlocks: ["cardio/hard"],
  notes: { break: { "cardio/zone2": "Easy only." } }, title: "Break",
} };
const ME = "u1";
const row = (id, effective_from, definition) => ({ id, name: id, assigned_to: ME, effective_from, definition });
const TWO = [row("v1", "-infinity", RULED), row("v2", J("06"), { ...clone(RULED) })];
const s = (v, more) => ({ done: {}, scales: { s: v }, ...more });
const rowsOf = (log) => Object.keys(log).map((d) => ({ day: d, payload: log[d] }));
const LOG = { [J("05")]: s(4), [J("07")]: { done: { three: true } } };
const score = (log, programs = TWO) => Object.fromEntries(buildPersonAdherence(rowsOf(log), [], groupPrograms(programs)[ME]).days.map((d) => [d.date, d]));

ok("adherence: a break that began under the previous version still holds", () => {
  const d = score(LOG)[J("07")];
  assert.equal(d.programRowId, "v2");
  assert.deepStrictEqual([d.doneCount, d.total], [1, 2], "one exercise of two, the score not logged");
});
ok("adherence: the first step may have been logged under the previous version", () => {
  const log = { [J("01")]: s(4), [J("05")]: s(2, { loads: { one: [{ w: 1, r: 5 }] } }), [J("07")]: s(2) };
  const renamed = clone(TWO);
  renamed[1].definition.blocks.strength.a.exercises[0].id = "one-b";
  assert.equal(score(log, renamed)[J("07")].total, 5, "everything is open again");
});
ok("adherence and progress give what the client's own history gives", () => {
  const resolver = (d) => (dateKey(d) < J("06") ? TWO[0] : TWO[1]).definition;
  const client = buildHistoryRows(LOG, {}, resolver);
  const mine = score(LOG);
  client.forEach((r) => assert.deepStrictEqual([mine[r.date].doneCount, mine[r.date].total], [r.doneCount, r.total], r.date));
  const ctx = { logRows: rowsOf(LOG), overrideRows: [], programRows: TWO, today: new Date(2027, 0, 9) };
  assert.deepStrictEqual(trendRowsFor(ctx).map((r) => [r.date, r.total]), client.map((r) => [r.date, r.total]));
});
ok("a version without the rule: nothing changes for its days", () => {
  const mixed = [row("v1", "-infinity", PLAIN), row("v2", J("06"), RULED)];
  const before = [row("v1", "-infinity", PLAIN)];
  assert.deepStrictEqual(score(LOG, mixed)[J("05")].total, score(LOG, before)[J("05")].total);
});

const args = (log, programRows = TWO, today = new Date(2027, 0, 7)) => ({ logRows: rowsOf(log), overrideRows: [], programRows, pctByDay: {}, today });
const logDay = (d, log, ...more) => logWeek({ weekStart: new Date(2027, 0, 4), ...args(log, ...more) }).days.find((x) => x.day === J(d));
ok("Training log: a paused session reads \"on a break\", on a day without a log too", () => {
  assert.equal(logDay("05", LOG).session.text, "Workout A + Hard ride (on a break)");
  assert.equal(logDay("06", LOG).session.text, "Workout A + Hard ride (on a break)");
  assert.equal(logDay("04", LOG).session.text, "Workout A + Hard ride");
});
ok("Training log: done anyway, it reads as always", () => {
  assert.equal(logDay("05", { [J("05")]: s(4, { done: { hard: true } }) }).session.text, "Workout A + Hard ride");
});
ok("Training log: paused exercises are not in \"not done\" or in the plan", () => {
  const d = dayDetail({ day: J("07"), names: {}, ...args({ ...LOG, [J("07")]: { done: {}, loads: { three: [{ w: 10, r: 8 }] } } }) });
  assert.deepStrictEqual([d.exercisesLogged, d.exercisesPlanned, d.notDone, d.onBreak], [1, 1, [], ["Exercise one", "Exercise two"]]);
  assert.equal(d.subtitle, "1 of 1 exercises logged · 2 on a break");
  assert.equal(d.tone.exercises, "on");
});
ok("Training log: sets logged on a paused exercise still count as logged", () => {
  const d = logDay("07", { ...LOG, [J("07")]: { done: {}, loads: { one: [{ w: 10, r: 8 }] } } });
  assert.deepStrictEqual([d.exercisesLogged, d.exercisesPlanned, d.strength.onBreak], [1, 2, ["Exercise two"]]);
});
ok("Training log: a workout that is all on a break has no 0 of 0", () => {
  const p = clone(RULED);
  p.blocks.strength.a.exercises.pop();
  const d = dayDetail({ day: J("05"), names: {}, ...args({ [J("05")]: s(4) }, [row("v1", "-infinity", p)]) });
  assert.deepStrictEqual([d.exercisesLogged, d.subtitle, d.title], [null, "2 on a break", "Workout A (on a break) + Hard ride (on a break)"]);
});
ok("Training log: a day to come reads it only before the earliest release date", () => {
  const at = (d) => logDay(d, { [J("05")]: s(4) }, TWO, new Date(2027, 0, 5)).session.text.includes("on a break");
  assert.deepStrictEqual(["06", "07", "08", "09"].map(at), [true, true, false, false]);
});
ok("Training log: without a rule every day is as before", () => {
  const d = logDay("05", LOG, [row("v1", "-infinity", PLAIN)]);
  assert.deepStrictEqual([d.session.text, d.strength.onBreak, d.exercisesPlanned], ["Workout A + Hard ride", [], 3]);
});

const check = (definition) => preflight({
  person: { id: ME, name: "Made Up" }, text: JSON.stringify(definition), effectiveFrom: J("20"),
  existingRows: [TWO[0]], logRows: [], ownerId: "owner", today: new Date(2027, 0, 9),
});
ok("editor: the rule passes through untouched", () => {
  const started = startDraft([TWO[0]], ME, new Date(2027, 0, 9));
  let d = setBlockField(started.draft, "cardio", "zone2", "label", "Zone two, longer");
  d = addBlock(d, "cardio", "Another ride");
  assert.deepStrictEqual(d.breakRule, RULED.breakRule);
  const r = check(d);
  assert.deepStrictEqual(r.blocking, []);
  assert.deepStrictEqual(r.row.definition.breakRule, RULED.breakRule);
  assert.ok(!diffDefinitions(RULED, d).some((l) => /break rule/i.test(l)));
});
ok("Check: retiring a block the rule names is a readable error, and restoring it clears it", () => {
  const retired = retireBlock(RULED, "cardio", "hard");
  const r = check(retired);
  assert.deepStrictEqual(r.blocking, ["The break rule names cardio/hard, which is retired. Restore the block, or have the rule changed first."]);
  assert.equal(r.row, null);
  assert.deepStrictEqual(check(retireBlock(RULED, "cardio", "zone2")).blocking.length, 1, "a block named only in a note counts too");
  assert.deepStrictEqual(check(restoreBlock(retired, "cardio", "hard")).blocking, []);
});
ok("Check: a rule the client's app would reject is blocked with the reason", () => {
  const bad = clone(RULED);
  bad.breakRule.breakBlocks = ["cardio/gone"];
  assert.deepStrictEqual(check(bad).blocking, ['The client app would reject this: breakRule.breakBlocks names "cardio/gone", which is not a block (slot/key)']);
  for (const odd of [null, 4, { breakBlocks: 5, notes: { break: null } }]) assert.equal(check({ ...clone(PLAIN), breakRule: odd }).ok, false);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
