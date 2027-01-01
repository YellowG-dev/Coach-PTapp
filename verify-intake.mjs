// verify-intake.mjs — the intake questions and the rules for reading answers.
// Step 10 Phase 4.   node verify-intake.mjs    # must end "0 failed"
//
// All answers here are made up. Never paste a real one: this repo is public.

import assert from "node:assert/strict";
import { INTAKE_SECTIONS, INTAKE_VERSION, MAX_TEXT, visibleSections, cleanAnswers, problems, reviewRows } from "./src/core/intake-questions.js";
import { STANDARD_SLOTS } from "./src/core/program-schema.js";

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name} — ${e.message}`); }
};
const questions = INTAKE_SECTIONS.flatMap((s) => s.questions);
const fields = questions.flatMap((q) => q.fields);
const numbers = (a) => visibleSections(a).flatMap((s) => s.questions.map((q) => q.n));
const full = { goal1: "a", rhythm: "regular", types: ["yoga"], venue: "b", days: ["1"], injuries: "no", restrictions: "no" };

check("26 questions, numbered 1-26 in order", () => assert.deepEqual(questions.map((q) => q.n), Array.from({ length: 26 }, (_, i) => i + 1)));
check("21 shown to everyone; 7, 8, 9, 21, 23 are conditional", () => {
  assert.equal(numbers({}).length, 21);
  assert.deepEqual(questions.filter((q) => q.when).map((q) => q.n), [7, 8, 9, 21, 23]);
});
check("every text exists in both languages", () => {
  [...INTAKE_SECTIONS, ...questions, ...fields.flatMap((f) => f.options || [])].forEach((x) => assert.ok(x.fi && x.en, JSON.stringify(x).slice(0, 80)));
  questions.forEach((q) => { assert.ok(q.use); if (q.fields.length > 1) q.fields.filter((f) => !f.options || f.fi).forEach((f) => assert.ok(f.fi && f.en, f.id)); });
});
check("field ids are unique; every condition points at a real option", () => {
  assert.equal(new Set(fields.map((f) => f.id)).size, fields.length);
  [...questions, ...fields].filter((x) => x.when).forEach((x) => {
    const target = fields.find((f) => f.id === x.when.field);
    assert.ok(target && x.when.any.every((id) => target.options.some((op) => op.id === id)), JSON.stringify(x.when));
  });
});
check("programme types are the standard slots plus other", () =>
  assert.deepEqual(fields.find((f) => f.id === "types").options.map((x) => x.id).sort(), [...STANDARD_SLOTS.map((s) => s.id), "other"].sort()));
check("strength opens 8 and 9; run opens 7 and 21; nutrition opens 23", () => {
  assert.deepEqual(numbers({ types: ["strength"] }).filter((n) => [7, 8, 9, 21, 23].includes(n)), [8, 9]);
  assert.deepEqual(numbers({ types: ["run"], track: ["nutrition"] }).filter((n) => [7, 8, 9, 21, 23].includes(n)), [7, 21, 23]);
});
check("an answer to a question no longer shown is not sent", () => {
  assert.equal(cleanAnswers({ track: ["nutrition"], weight: 80 }).weight, 80);
  assert.equal("weight" in cleanAnswers({ track: ["sleep"], weight: 80 }), false);
  assert.equal("endurance" in cleanAnswers({ types: ["strength"], endurance: "x" }), false);
});
check("unknown fields, unknown options and blanks are dropped", () =>
  assert.deepEqual(cleanAnswers({ evil: 1, goal1: "  a ", goal2: "  ", types: ["run", "golf"], rhythm: "x" }), { goal1: "a", types: ["run"] }));
check("Garmin is a known device, and the body composition option is named in both languages", () => {
  const rows = (lang) => reviewRows({ device: ["garmin"], tests: ["inbody"] }, lang).map((r) => r.text);
  assert.ok(rows("fi").includes("Garmin")); assert.ok(rows("fi").includes("Kehonkoostumusmittaus"));
  assert.ok(rows("en").includes("Body composition measurement"));
});
check("'none' stands alone", () => assert.deepEqual(cleanAnswers({ device: ["oura", "none"] }).device, ["none"]));
check("numbers: decimal comma read, out of range is a problem", () => {
  assert.equal(cleanAnswers({ track: ["nutrition"], weight: "72,5" }).weight, 72.5);
  assert.deepEqual(problems({ ...full, types: ["run"], maxHr: "17" }), [{ n: 21, id: "maxHr", why: "invalid" }]);
});
check("empty form lists exactly the required fields", () =>
  assert.deepEqual(problems({}).map((p) => p.id), ["goal1", "rhythm", "types", "venue", "days", "injuries", "restrictions"]));
check("required fields filled → nothing stops sending", () => assert.deepEqual(problems(full), []));
check("empty, null and broken input never throw", () => {
  [null, undefined, {}, { types: "run", days: null, maxHr: {}, goal1: 5 }].forEach((a) => { cleanAnswers(a); problems(a); reviewRows(a); });
});
check("review lists every asked question; unanswered is null", () => {
  const rows = reviewRows(full, "en");
  assert.equal(rows.length, 21);
  assert.equal(rows.find((r) => r.n === 15).text, "no");
  assert.equal(rows.find((r) => r.n === 26).text, null);
});
check("review reads options, units and labels in both languages", () => {
  const a = { ...full, days: ["6", "1"], minWeekday: 45, minWeekend: 90 };
  const pick = (lang, n) => reviewRows(a, lang).find((r) => r.n === n).text;
  assert.equal(pick("en", 12), "Mon, Sat");
  assert.equal(pick("fi", 13), "Arkena: 45 min\nViikonloppuna: 90 min");
});
check("the longest possible answers fit the database limit (60,000 bytes)", () => {
  const a = {};
  fields.forEach((f) => { a[f.id] = f.type === "multi" ? f.options.filter((x) => !x.alone).map((x) => x.id) : f.type === "choice" ? f.options[0].id : f.type === "number" ? f.max : f.type === "date" ? "2027-01-01" : "ä".repeat(MAX_TEXT + 50); });
  const bytes = Buffer.byteLength(JSON.stringify(cleanAnswers(a)));
  assert.ok(bytes < 58000, `${bytes} bytes`);
});
check("version is set", () => assert.match(INTAKE_VERSION, /^\d{4}-\d{2}-\d{2}-v\d+$/));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
