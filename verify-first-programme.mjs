// verify-first-programme.mjs — the model behind a new client's first programme
// (src/core/first-programme.js and its parts of editor.js and publish.js).
// Step 10 Phase 4b.   node verify-first-programme.mjs    # must end "0 failed"
//
// All answers here are made up. Never paste a real one: this repo is public.

import fs from "node:fs";
import assert from "node:assert/strict";
import {
  slugify, openDraft, startDraft, addBlock, addNewExercise, addExistingExercise, setScheduleCell, copyWeek, retireBlock, setBlockField,
  setExerciseField, setDayNote, setOptionLabel, addSlot, addWatchFields, canAddWatchFields, dailyTasks, diffDefinitions, sameContent,
  saveDraft, loadDraft, pruneDrafts,
} from "./src/core/editor.js";
import {
  FIRST_BASE, NO_CHECKS, familyId, blankProgramme, intakeStart, firstProgrammeProblems, firstProgrammeWarnings, editDraft,
  setDailyChecks, readDailyChecks, dailyChecksEditable, dailyCheckProblems, usableChecks,
  setProgramText, readProgramText, refreshProgramTab, programTabGenerated,
} from "./src/core/first-programme.js";
import { validate, STANDARD_SLOTS, SKI_BLOCKS } from "./src/core/program-schema.js";
import { buildSections } from "./src/core/engine.js";
import { preflight, nextProgramRowId } from "./src/core/publish.js";

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message}`); }
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const rows = JSON.parse(fs.readFileSync("./fixtures/programs.json", "utf8"));
const clean = (def) => assert.deepEqual(validate(def), { ok: true, errors: [], warnings: [] });

// Objects with their keys in another order. `jsonb` is Postgres's own: shorter
// keys first, then by character. `reversed` shares no order with either side.
const reorder = (v, sort) => Array.isArray(v) ? v.map((x) => reorder(x, sort))
  : v && typeof v === "object" ? Object.fromEntries(sort(Object.keys(v)).map((k) => [k, reorder(v[k], sort)])) : v;
const jsonb = (v) => reorder(v, (ks) => ks.sort((a, b) => a.length - b.length || (a < b ? -1 : 1)));
const reversed = (v) => reorder(v, (ks) => ks.reverse());

const PERSON = { id: "new-1", name: "Päivi" };
const blank = (slots) => blankProgramme({ id: "paivi", clientName: "Päivi", slots });
const ALL = { weight: true, sleep: true, steps: true, stepsTarget: "8000", energy: true, pain: true, painName: "Testikipu", alcohol: true, alcoholLine: 14 };
/** Strength and Run with one session each, both in both weeks. */
function small() {
  let d = blank(["run", "strength"]);
  const edit = (fn) => { d = editDraft(d, fn); };
  edit((x) => addBlock(x, "strength", "Full body"));
  edit((x) => addNewExercise(x, "strength", "full-body", { name: "Kyykky" }, []));
  edit((x) => addBlock(x, "run", "Easy run"));
  edit((x) => addWatchFields(x, "run", "easy-run", [], []));
  edit((x) => setScheduleCell(x, "A", "1", "strength", "full-body"));
  edit((x) => setScheduleCell(x, "A", "3", "run", "easy-run"));
  edit((x) => copyWeek(x, "A", "B"));
  return d;
}
const flight = (def, existingRows = [], o = {}) => preflight({
  person: PERSON, text: JSON.stringify(def), effectiveFrom: "2027-02-01", existingRows, logRows: [], ownerId: "coach", today: new Date(2027, 0, 15), ...o,
});
const version = (def, o = {}) => ({ id: "paivi-2027-01", name: "Päivi v1", assigned_to: PERSON.id, effective_from: "2027-01-10", definition: def, ...o });

/* ------------------------------------ ids ---------------------------------- */

check("familyId: marks are folded, a taken id gets a number, no a–z becomes client", () => {
  assert.equal(familyId("Päivi", []), "paivi");
  assert.equal(familyId("Päivi", [{ definition: { id: "paivi" } }]), "paivi-2");
  assert.equal(familyId("Päivi", [{ definition: { id: "paivi" } }, { definition: { id: "paivi-2" } }, { definition: null }]), "paivi-3");
  assert.equal(familyId("Юлия", []), "client");
  assert.equal(familyId("", [{ definition: { id: "client" } }]), "client-2");
  assert.equal(nextProgramRowId({ id: familyId("Päivi", []) }, "2027-01-02", []), "paivi-2027-01");
});
check("slugify: folds marks; unchanged for every name in the fixtures", () => {
  const before = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "");
  let n = 0;
  rows.forEach((r) => JSON.stringify(r.definition, (k, v) => { if (k === "name") { n++; assert.equal(slugify(v), before(v), v); } return v; }));
  assert.ok(n > 300, `only ${n} names`);
  assert.equal(slugify("Ylätalja – sivuääni Å"), "ylatalja-sivuaani-a");
});

/* ------------------------------ blank programme ---------------------------- */

check("blankProgramme: every choice of slots validates without errors or warnings", () => {
  for (let m = 1; m < 2 ** STANDARD_SLOTS.length; m++) clean(blank(STANDARD_SLOTS.filter((_, i) => m & (1 << i)).map((s) => s.id)));
});
check("blankProgramme: catalogue order, both weeks, Notes only, no deload keys", () => {
  const d = blank(["yoga", "run", "strength"]);
  assert.deepEqual(d.slots, ["strength", "run", "yoga"]);
  const week = { 0: {}, 1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 6: {} };
  assert.deepEqual(d.schedule, { A: week, B: week });
  assert.equal(d.restLabel, "Rest Day"); assert.equal(d.schemaVersion, 2); assert.equal(d.clientName, "Päivi");
  assert.deepEqual(dailyTasks(d).map((t) => t.id), ["chk-notes"]);
  assert.deepEqual(d.tracking, { scales: [], numbers: [], rates: [] });
  assert.ok(!Object.keys(d).some((k) => /deload/i.test(k)));
});
check("blankProgramme: cardio types, zones and heart rate only with a cardio slot", () => {
  const run = blank(["run"]);
  assert.equal(run.usesHeartRate, true); assert.deepEqual(run.hrZones.map((z) => z.id), ["PK1", "PK2", "VK"]);
  assert.equal(run.cardioTypes.find((t) => t.id === "run").slot, "run");
  const gym = blank(["strength", "yoga"]);
  for (const k of ["usesHeartRate", "hrZones", "cardioTypes"]) assert.ok(!(k in gym), k);
});

/* ----------------------------------- intake -------------------------------- */

const ANSWERS = { goal1: "x", types: ["other", "strength", "run"], typesOther: "Melonta", days: ["0", "3", "1"], start: "2027-03-01", track: ["weight", "steps", "nutrition"], dailyScale: "Energia" };
check("intakeStart: slots, checks from track only, hints, days Monday first", () => {
  assert.deepEqual(intakeStart(ANSWERS, "2027-01-02"), {
    slots: ["strength", "run"], otherSport: "Melonta", checks: { ...NO_CHECKS, weight: true, steps: true },
    when: "2027-03-01", days: ["1", "3", "0"], dailyScale: "Energia", wantsNutrition: true,
  });
});
check("intakeStart: a start that has passed becomes tomorrow; no answers tick nothing", () => {
  assert.equal(intakeStart({ ...ANSWERS, start: "2027-01-01" }, "2027-01-02").when, "2027-01-02");
  assert.equal(intakeStart({ ...ANSWERS, start: "2027-01-02" }, "2027-01-02").when, "2027-01-02");
  assert.deepEqual(intakeStart(null, "2027-01-02"), { slots: [], otherSport: null, checks: NO_CHECKS, when: "2027-01-02", days: [], dailyScale: null, wantsNutrition: false });
  assert.equal(intakeStart({ types: ["run"], typesOther: "hidden" }, "2027-01-02").otherSport, null);
});

/* -------------------------------- daily checks ------------------------------ */

const ONE = {
  weight: { weight: true }, sleep: { sleep: true }, steps: { steps: true, stepsTarget: 12500 }, energy: { energy: true },
  pain: { pain: true, painName: "Testikipu" }, alcohol: { alcohol: true }, "alcohol 14": { alcohol: true, alcoholLine: 14 }, "alcohol 7": { alcohol: true, alcoholLine: 7 },
};
check("each check alone and all together validate without errors or warnings", () => {
  for (const s of [...Object.values(ONE), ALL, {}]) clean(setDailyChecks(blank(["run"]), s));
});
check("all checks: the exact tasks and tracking entries, in order", () => {
  const d = setDailyChecks(blank(["run"]), ALL);
  const scale = [1, 2, 3, 4, 5];
  assert.deepEqual(d.daily, [{ key: "check", cat: "check", title: "Daily Check", tasks: [
    { id: "chk-weigh", name: "Morning weigh-in", type: "number", unit: "kg", presc: "7-day rolling avg" },
    { id: "chk-sleep", name: "Sleep", type: "number", unit: "h", presc: "Hours slept last night" },
    { id: "chk-walk", name: "Walk 8,000 steps", presc: "Daily step target", auto: { source: "steps", min: 8000 } },
    { id: "chk-energy", name: "Energy today", type: "scale", presc: "1 = wiped out · 5 = great", scale },
    { id: "chk-pain", name: "Testikipu", type: "scale", presc: "1 = none · 5 = severe", scale },
    { id: "chk-alcohol", name: "Alcohol", type: "choice", presc: "1 unit = 1 beer · 12 cl wine · 4 cl spirits", countId: "chk-alc-units", countUnit: "units", countLabel: "How many?", zeroOption: "none",
      options: [{ zero: true, label: "None", value: "none" }, { label: "Wine", value: "wine" }, { label: "Beer", value: "beer" }, { label: "Other", value: "other" }] },
    { id: "chk-notes", name: "Notes", type: "notes", presc: "Optional — how the day felt" },
  ] }]);
  assert.deepEqual(d.tracking, {
    scales: [{ id: "chk-energy", label: "Energy", max: 5, chart: true, rolling: 7 }, { id: "chk-pain", label: "Testikipu", max: 5, chart: true, rolling: 7 }],
    numbers: [
      { id: "chk-weigh", label: "Bodyweight", unit: "kg", chart: true, rolling: 7 }, { id: "chk-sleep", label: "Sleep", unit: "h", chart: true, rolling: 7 },
      { id: "chk-alc-units", label: "Alcohol", unit: "units", chart: true, rollingTotal: 7, reference: 14, referenceLabel: "14 units/wk — THL moderate-risk level for men" },
    ],
    rates: [{ id: "chk-walk", label: "Step target", rolling: 7 }],
  });
  const women = setDailyChecks(blank(["run"]), ONE["alcohol 7"]).tracking.numbers[0];
  assert.equal(women.reference, 7); assert.equal(women.referenceLabel, "7 units/wk — THL moderate-risk level for women");
  assert.ok(!("reference" in setDailyChecks(blank(["run"]), ONE.alcohol).tracking.numbers[0]));
});
check("the live programmes' alcohol task and entry are the same as written here", () => {
  const ville = rows.find((r) => r.id === "ville-2026-10").definition, mine = setDailyChecks(blank(["run"]), ONE["alcohol 14"]);
  const by = (list, id) => list.find((t) => t.id === id);
  assert.ok(sameContent(by(dailyTasks(ville), "chk-alcohol"), by(dailyTasks(mine), "chk-alcohol")));
  assert.ok(sameContent(by(ville.tracking.numbers, "chk-alc-units"), mine.tracking.numbers[0]));
});
check("un-ticking removes the task and its tracking entry, nothing else", () => {
  const all = setDailyChecks(blank(["run"]), ALL);
  for (const [tick, id, entry] of [["weight", "chk-weigh"], ["sleep", "chk-sleep"], ["steps", "chk-walk"], ["energy", "chk-energy"], ["pain", "chk-pain"], ["alcohol", "chk-alcohol", "chk-alc-units"]]) {
    const want = clone(all);
    want.daily[0].tasks = want.daily[0].tasks.filter((t) => t.id !== id);
    for (const l of Object.keys(want.tracking)) want.tracking[l] = want.tracking[l].filter((t) => t.id !== (entry || id));
    assert.deepEqual(setDailyChecks(all, { ...readDailyChecks(all), [tick]: false }), want, tick);
  }
});
check("steps and pain must be filled in", () => {
  for (const bad of ["", "0", "-5", "8000.5", "8 000", "abc", "99999999999999999999"]) {
    assert.equal(dailyCheckProblems({ ...NO_CHECKS, steps: true, stepsTarget: bad }).length, 1, bad);
    assert.throws(() => setDailyChecks(blank(["run"]), { steps: true, stepsTarget: bad }), /whole number/);
  }
  assert.throws(() => setDailyChecks(blank(["run"]), { pain: true, painName: "  " }), /needs a name/);
  assert.equal(usableChecks({ ...ALL, painName: "", stepsTarget: "x" }).pain, false);
  const name = (n) => dailyTasks(setDailyChecks(blank(["run"]), { steps: true, stepsTarget: n }))[0].name;
  assert.deepEqual([1, 999, 1000, 12500, 1234567].map(name), ["Walk 1 steps", "Walk 999 steps", "Walk 1,000 steps", "Walk 12,500 steps", "Walk 1,234,567 steps"]);
});
check("daily checks read back and write the same, also when the database has reordered the keys", () => {
  for (const s of [...Object.values(ONE), ALL, {}]) {
    const d = setDailyChecks(blank(["run"]), s);
    for (const back of [d, jsonb(d), reversed(d)]) {
      assert.ok(dailyChecksEditable(back));
      assert.ok(sameContent(setDailyChecks(back, readDailyChecks(back)), back));
      assert.deepEqual(diffDefinitions(back, setDailyChecks(back, readDailyChecks(back))), []);
    }
    assert.deepEqual(usableChecks(readDailyChecks(reversed(d))), usableChecks(s));
  }
  const d = setDailyChecks(blank(["run"]), ALL);
  assert.notEqual(JSON.stringify(reversed(d)), JSON.stringify(d), "the reordering did nothing");
});
check("one thing changed by hand → edited by hand", () => {
  const d = setDailyChecks(blank(["run"]), ALL);
  const hand = (fn) => { const c = clone(d); fn(c); return dailyChecksEditable(c); };
  assert.equal(hand(() => {}), true);
  assert.equal(hand((c) => { c.daily[0].tasks[0].presc = "x"; }), false);
  assert.equal(hand((c) => { c.daily[0].tasks.reverse(); }), false);
  assert.equal(hand((c) => { c.daily.push({ key: "mobility", tasks: [] }); }), false);
  assert.equal(hand((c) => { c.tracking.numbers.push({ id: "run-dist", label: "Distance" }); }), false);
  assert.equal(hand((c) => { c.tracking.numbers[2].reference = 10; }), false);
  assert.equal(hand((c) => { delete c.daily[0].tasks[2].auto; }), false);
  assert.equal(hand((c) => { c.daily = {}; }), false);
});

/* -------------------------------- Program tab ------------------------------- */

const week = (w) => ({ type: "week", week: w });
check("Program tab: text card only with text, the week, and one card per slot with something in it", () => {
  const d = small();
  assert.deepEqual(d.programView, [
    { title: "The week", color: "accent", defaultOpen: true, body: [week("A")] },
    { title: "Strength", color: "cat:strength", body: [{ type: "exercises", group: "strength", keys: ["full-body"], groupByBlock: true, excludeTyped: true }] },
    { title: "Run", color: "cat:run", body: [{ type: "exercises", group: "run", keys: ["easy-run"], groupByBlock: true, excludeTyped: true }] },
  ]);
  const t = setProgramText(d, "  Kymppi kesällä \n\n Ei hyppyjä\r\n");
  assert.deepEqual(t.programView[0], { title: "Goals and limits", color: "accent", defaultOpen: true, body: [{ type: "paragraph", text: "Kymppi kesällä" }, { type: "paragraph", text: "Ei hyppyjä" }] });
  assert.equal(readProgramText(t), "Kymppi kesällä\nEi hyppyjä");
  assert.deepEqual(t.programView.slice(1), d.programView);
  assert.deepEqual(setProgramText(t, " \n ").programView, d.programView);
  clean(t);
});
check("Program tab: two weeks are shown when they differ, not when a cell was only cleared", () => {
  const d = small();
  const other = editDraft(d, (x) => setScheduleCell(x, "B", "3", "run", null));
  assert.deepEqual(other.programView[0].body, [{ type: "heading", text: "Week A" }, week("A"), { type: "heading", text: "Week B" }, week("B")]);
  clean(other);
  assert.deepEqual(editDraft(d, (x) => setScheduleCell(x, "B", "6", "run", null)).programView[0].body, [week("A")]);
});
check("Program tab reads back and writes the same after the database has reordered the keys", () => {
  let d = setProgramText(small(), "Yksi\nKaksi");
  d = editDraft(d, (x) => addBlock(x, "strength", "B"));
  d = editDraft(d, (x) => addNewExercise(x, "strength", "b", { name: "Veto" }, []));
  for (const back of [d, jsonb(d), reversed(d)]) {
    assert.ok(programTabGenerated(back));
    assert.ok(sameContent(refreshProgramTab(back), back));
    assert.deepEqual(readProgramText(back), "Yksi\nKaksi");
  }
  assert.notDeepEqual(Object.keys(reversed(d).blocks.strength), Object.keys(d.blocks.strength), "the blocks were not reordered");
});
check("retiring and renaming a block in a generated tab still validates", () => {
  let d = setProgramText(small(), "Teksti");
  d = editDraft(d, (x) => addBlock(x, "strength", "Upper"));
  d = editDraft(d, (x) => addNewExercise(x, "strength", "upper", { name: "Veto" }, []));
  assert.deepEqual(d.programView[2].body[0].keys, ["full-body", "upper"]);
  d = editDraft(d, (x) => setBlockField(x, "strength", "upper", "label", "Yläkroppa"));
  d = editDraft(d, (x) => setOptionLabel(x, "strength", "upper", "Ylä"));
  d = editDraft(d, (x) => retireBlock(x, "strength", "full-body"));
  assert.deepEqual(d.programView[2].body[0].keys, ["upper"]);
  assert.equal(readProgramText(d), "Teksti"); assert.ok(programTabGenerated(d)); clean(d);
});

/* ------------------------- programmes written by hand ----------------------- */

check("every fixture programme is edited by hand, and an unrelated edit leaves those parts alone", () => {
  for (const r of rows) {
    const d = r.definition, before = clone(d);
    assert.equal(dailyChecksEditable(d), false, r.id); assert.equal(programTabGenerated(d), false, r.id);
    const slot = d.slots[0], key = d.slotOptions[slot].find((o) => o.value).value;
    for (const fn of [
      (x) => setDayNote(x, "A", "2", "Huomio"),
      (x) => addBlock(x, slot, "Uusi"),
      (x) => addNewExercise(x, slot, key, { name: "Uusi liike" }, []),
      (x) => setBlockField(x, slot, key, "label", "Toinen nimi"),
      (x) => copyWeek(x, "A", "B"),
    ]) {
      const out = editDraft(d, fn);
      for (const k of ["daily", "tracking", "programView"]) assert.deepEqual(out[k], before[k], `${r.id} ${k}`);
      assert.ok(!diffDefinitions(d, out).some((l) => /^(Daily checks|Program tab)/.test(l)));
    }
    assert.deepEqual(d, before, `${r.id} was mutated`);
  }
});
check("nothing mutates its input", () => {
  const d = setDailyChecks(small(), ALL), snap = clone(d);
  setDailyChecks(d, {}); setProgramText(d, "x"); refreshProgramTab(d); readDailyChecks(d); dailyChecksEditable(d); programTabGenerated(d);
  editDraft(d, (x) => addBlock(x, "run", "Pitkä")); firstProgrammeProblems(d); firstProgrammeWarnings(d); diffDefinitions({}, d);
  const plain = editDraft(d, (x) => addBlock(x, "run", "Long")), p2 = clone(plain);
  addWatchFields(plain, "run", "long", [d], []);
  assert.deepEqual(d, snap); assert.deepEqual(plain, p2); assert.deepEqual(NO_CHECKS.steps, false);
});

/* ---------------------------------- publishing ------------------------------ */

check("a whole first programme passes the check without warnings", () => {
  const r = flight(setProgramText(setDailyChecks(small(), ALL), "Teksti"));
  assert.deepEqual([r.ok, r.blocking, r.warnings], [true, [], []]);
  assert.equal(r.row.id, "paivi-2027-02"); assert.equal(r.row.assigned_to, PERSON.id); assert.equal(r.row.effective_from, "2027-02-01");
});
check("an empty week blocks a first programme, not a client with versions", () => {
  const d = small(), empty = blank(["run"]).schedule.A;
  const onlyA = refreshProgramTab({ ...d, schedule: { A: d.schedule.A, B: empty } }), onlyB = refreshProgramTab({ ...d, schedule: { A: empty, B: d.schedule.B } });
  assert.deepEqual(flight(onlyA).blocking, ["Week B has no sessions. Use “Make Week B same as A”."]);
  assert.deepEqual(flight(onlyB).blocking, ["Week A has no sessions. Use “Make Week A same as B”."]);
  assert.equal(flight(onlyA).row, null);
  for (const x of [onlyA, onlyB]) assert.deepEqual(flight(x, [version(d)]).blocking, []);
  // Somebody else's version does not count as this client's.
  assert.equal(flight(onlyA, [version(d, { assigned_to: "other" })]).ok, false);
  // A note or a cleared cell is not a session.
  assert.equal(firstProgrammeProblems(setDayNote(setScheduleCell(onlyA, "B", "1", "run", null), "B", "1", "Lepo")).length, 1);
});
check("an empty session blocks when it is in the week, and warns when it is not", () => {
  let d = editDraft(small(), (x) => addBlock(x, "run", "Long run"));
  assert.deepEqual(flight(d).blocking, []);
  assert.match(flight(d).warnings.join(), /^Long run has no exercises\./);
  d = ["A", "B"].reduce((x, w) => editDraft(x, (y) => setScheduleCell(y, w, "6", "run", "long-run")), d);
  assert.deepEqual(flight(d).blocking, ["Long run is in the week but has no exercises."]);
  assert.deepEqual(flight(d).warnings, []);
  assert.deepEqual([flight(d, [version(small())]).ok, flight(d, [version(small())]).warnings], [true, []]);
});
check("a pasted definition with parts missing is reported, never a crash", () => {
  for (const d of [{}, { id: "x", slots: ["run"], blocks: { run: { a: null } }, schedule: { A: { 1: { run: "a" } } }, slotOptions: { run: [null, { value: "a" }] } }, { slots: "run", schedule: 3 }]) {
    assert.equal(flight(d).ok, false);
  }
});

/* ------------------------------- a later version ---------------------------- */

check("openDraft: in force as startDraft, else the newest version, else a first programme", () => {
  const now = version(small()), feb = version(small(), { id: "feb", effective_from: "2027-02-01" }), mar = version(small(), { id: "mar", effective_from: "2027-03-01" });
  assert.deepEqual(openDraft([now, mar], PERSON.id, "2027-01-20"), startDraft([now, mar], PERSON.id, "2027-01-20"));
  const later = openDraft([mar, feb], PERSON.id, "2027-01-20");
  assert.equal(later.baseId, "mar"); assert.equal(later.startsLater, true); assert.equal(later.baseFrom, "2027-03-01");
  assert.equal(startDraft([feb], PERSON.id, "2027-01-20").draft, null);
  const none = openDraft([version(small(), { assigned_to: "other" })], PERSON.id, "2027-01-20");
  assert.equal(none.draft, null); assert.equal(none.first, true);
});

/* ---------------------------------- watch fields ---------------------------- */

const run = (d, key) => d.blocks.run[key];
check("watch fields: names, units and texts of the Ski template, linked", () => {
  const b = run(small(), "easy-run"), ski = SKI_BLOCKS["xc-classic"];
  const asRun = (v) => JSON.parse(JSON.stringify(v).replaceAll("ski-", "run-"));
  assert.deepEqual(b.exercises[0], { id: "easy-run", name: "Easy run" });
  assert.deepEqual(b.exercises.slice(1), asRun(ski.exercises.slice(1)));
  assert.deepEqual(b.cardio, asRun(ski.cardio));
  assert.deepEqual(b.exercises.slice(1).map((e) => e.id), ["run-dist", "run-dur", "run-hr-avg", "run-hr-max"]);
});
check("watch fields: the day shows one tick and four result fields", () => {
  const sec = buildSections(new Date(2027, 0, 6), { weekType: "A" }, small()).find((s) => s.key === "run");
  assert.equal(sec.tasks.filter((t) => t.resultField).length, 4);
  assert.deepEqual(sec.tasks.filter((t) => !t.resultField).map((t) => [t.id, t.viaTaskId]), [["easy-run", "run-dur"]]);
});
check("watch fields: a second block shares the ids; an exercise that is there is kept", () => {
  let d = editDraft(small(), (x) => addBlock(x, "run", "Long run"));
  d = editDraft(d, (x) => addNewExercise(x, "run", "long-run", { name: "Pitkä lenkki" }, []));
  d = editDraft(d, (x) => addWatchFields(x, "run", "long-run", [small()], []));
  assert.deepEqual(run(d, "long-run").exercises.map((e) => e.id), ["pitka-lenkki", "run-dist", "run-dur", "run-hr-avg", "run-hr-max"]);
  assert.deepEqual(run(d, "long-run").exercises.slice(1), run(d, "easy-run").exercises.slice(1));
  assert.deepEqual(run(d, "long-run").cardio, run(d, "easy-run").cardio);
  clean(d); assert.deepEqual(flight(d).blocking, []);
  // A field that is already in the block is linked, not added twice.
  let e = addBlock(small(), "run", "Third");
  e = addExistingExercise(e, "run", "third", run(small(), "easy-run").exercises[1]);
  e = addWatchFields(e, "run", "third", [], []);
  assert.deepEqual(run(e, "third").exercises.map((x) => x.id).sort(), ["run-dist", "run-dur", "run-hr-avg", "run-hr-max", "third"]);
});
check("watch fields: an id with another name or type throws and changes nothing", () => {
  const d = addBlock(blank(["run"]), "run", "Easy"), snap = clone(d);
  const clash = (ex) => [{ ...small(), blocks: { run: { x: { label: "x", exercises: [ex] } } } }];
  assert.throws(() => addWatchFields(d, "run", "easy", clash({ id: "run-dist", name: "Matka", type: "number" }), []), /run-dist already belongs to "Matka".*Nothing was changed/);
  assert.throws(() => addWatchFields(d, "run", "easy", clash({ id: "run-dur", name: "Duration" }), []), /run-dur already belongs/);
  const inDaily = { ...d, daily: [{ key: "check", tasks: [{ id: "run-hr-max", name: "Muu", type: "number" }] }] };
  assert.throws(() => addWatchFields(inDaily, "run", "easy", [], []), /run-hr-max already belongs/);
  assert.deepEqual(d, snap);
  assert.ok(run(addWatchFields(d, "run", "easy", [small()], []), "easy").cardio);
});
check("watch fields: the added session never takes one of the four ids, nor a taken one", () => {
  const d = addBlock(blank(["run"]), "run", "Run dist");
  assert.equal(run(addWatchFields(d, "run", "run-dist", [], []), "run-dist").exercises[0].id, "run-dist-2");
  assert.equal(run(addWatchFields(addBlock(d, "run", "Easy"), "run", "easy", [], ["easy"]), "easy").exercises[0].id, "easy-2");
});
check("watch fields: offered only for a cardio session without any", () => {
  assert.equal(canAddWatchFields("run", {}), true); assert.equal(canAddWatchFields("run", { durationMin: 30 }), true); assert.equal(canAddWatchFields("tennis", undefined), true);
  assert.equal(canAddWatchFields("run", { hrMaxTaskId: "x" }), false); assert.equal(canAddWatchFields("strength", {}), false); assert.equal(canAddWatchFields("yoga", {}), false);
  assert.throws(() => addWatchFields(small(), "strength", "full-body", [], [])); assert.throws(() => addWatchFields(small(), "run", "easy-run", [], []));
});
check("a new exercise does not take a daily check's id", () => {
  const d = setDailyChecks(small(), ALL), ids = dailyTasks(d).map((t) => t.id);
  assert.equal(addNewExercise(d, "strength", "full-body", { name: "Chk sleep" }, ids).blocks.strength["full-body"].exercises.at(-1).id, "chk-sleep-2");
});

/* ---------------------------------- change list ----------------------------- */

check("change list: a first programme lists everything, without the text or the pain scale's name", () => {
  const lines = diffDefinitions({}, setProgramText(setDailyChecks(small(), ALL), "Salainen vamma"));
  for (const want of ["Session type added: Strength", "Session type added: Run", "Schedule A · Mon: strength — → full-body", "Schedule B · Wed: run — → easy-run",
    'Block added: run/easy-run "Easy run"', "Exercise added to strength/full-body: Kyykky (kyykky)", "Zones changed", "Cardio types changed",
    "Daily checks: added Weight, Sleep, Steps, Energy, Pain, Alcohol, Notes", "Program tab text changed"]) assert.ok(lines.includes(want), `${want}\n${lines.join("\n")}`);
  assert.doesNotMatch(lines.join("\n"), /Salainen|Testikipu/);
  assert.deepEqual(diffDefinitions(null, blank(["strength"])), ["Session type added: Strength", "Daily checks: added Notes"]);
});
check("change list: added, removed and changed checks, and nothing for a reordered copy", () => {
  const d = setDailyChecks(small(), { ...ALL, weight: false });
  const out = setDailyChecks(d, { ...ALL, sleep: false, stepsTarget: 9000, painName: "Toinen", alcoholLine: 7 });
  assert.deepEqual(diffDefinitions(d, out), ["Daily checks: added Weight", "Daily checks: removed Sleep", "Daily checks: changed Steps, Pain, Alcohol"]);
  assert.deepEqual(diffDefinitions(jsonb(d), reversed(d)), []);
});

/* ------------------------------------ drafts -------------------------------- */

function store(entries = {}) {
  const m = new Map(Object.entries(entries));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
}
check("a first draft is stored with its own base id and date", () => {
  const s = store();
  saveDraft(s, "p", FIRST_BASE, small(), "2027-01-01T10:00:00Z", "2027-02-01");
  assert.deepEqual(loadDraft(s, "p"), { baseId: "(first)", savedAt: "2027-01-01T10:00:00Z", when: "2027-02-01", draft: small() });
  saveDraft(s, "p", "x", small(), "2027-01-01T10:00:00Z");
  assert.ok(!("when" in loadDraft(s, "p")));
});
const C1 = (o = {}) => ({ code: "C1", text_version: "2026-11-28-v1", given_at: "2026-12-01T00:00:00Z", ended_at: null, end_reason: null, ...o });
const ENDED = C1({ ended_at: "2027-01-05T00:00:00Z", end_reason: "withdrawn" });
const person = (id, o = {}) => ({ id, isSelf: false, state: "ok", ...o });
const loaded = (o = {}) => ({
  ok: true, roster: [person("me", { isSelf: true }), person("a"), person("paused", { state: "paused" }), person("ended", { state: "paused" }), person("again"), person("never")],
  consents: { error: null, byUser: { me: [ENDED], a: [C1()], paused: [C1()], ended: [ENDED], again: [ENDED, C1({ given_at: "2027-01-06T00:00:00Z" })] } }, ...o,
});
const drafts = () => store(Object.fromEntries([...["me", "a", "paused", "ended", "again", "never", "gone"].map((id) => [`coachDraft_${id}`, "{}"]), ["ptAppCoach_auth", "x"], ["overviewKpis_gone", "x"]]));
check("drafts go when the client is off the roster or C1 has ended, and only then", () => {
  const s = drafts(); pruneDrafts(s, loaded());
  assert.deepEqual(s.keys(), ["coachDraft_me", "coachDraft_a", "coachDraft_paused", "coachDraft_again", "coachDraft_never", "ptAppCoach_auth", "overviewKpis_gone"]);
});
check("drafts stay after a failed load or a failed consents read", () => {
  for (const d of [null, loaded({ ok: false }), { ok: false, roster: [] }, loaded({ consents: { error: "no", byUser: {} } }), loaded({ consents: undefined })]) {
    const s = drafts(); pruneDrafts(s, d); assert.equal(s.keys().length, 9);
  }
  pruneDrafts(null, loaded()); // no storage
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
