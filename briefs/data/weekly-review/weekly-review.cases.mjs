// Cases for weekly-review.mjs. Run: node weekly-review.cases.mjs — MUST end "0 failed".
// All texts are invented.
import assert from "node:assert/strict";
import { readReviews, cardReview, pastReviews, weekLabel } from "./weekly-review.mjs";

let passed = 0, failed = 0;
const check = (name, fn) => { try { fn(); passed++; } catch (e) { failed++; console.log("FAIL", name, "\n    ", String(e.message).split("\n")[0]); } };

const ME = "me", full = {
  v: 1, summary: "A good week.", good: ["Two sessions done."], stand: ["On track."], last: "You tried the first idea.",
  ideas: [{ title: "Idea one", text: "Why one." }, { title: "Idea two", text: "Why two." }], pick: { idea: 2, why: "It helps most." },
};
const row = (week_start, over = {}) => ({ user_id: ME, week_start, review: full, created_at: "2027-03-08T07:00:00Z", cleared_at: null, ...over });
const weeks = (l) => l.map((r) => r.week);

check("no rows, for every kind of nothing", () => {
  for (const none of [[], null, undefined]) {
    assert.deepEqual(readReviews(none, ME), []);
    assert.equal(cardReview(readReviews(none, ME), "2027-03-08"), null);
    assert.deepEqual(pastReviews(readReviews(none, ME), "2027-03-08"), []);
  }
});
check("a full review", () => assert.deepEqual(readReviews([row("2027-03-01")], ME), [{
  week: "2027-03-01", cleared: false, summary: "A good week.", good: ["Two sessions done."], stand: ["On track."],
  last: "You tried the first idea.", ideas: full.ideas, pick: { title: "Idea two", why: "It helps most." } }]));
check("another person's row is ignored", () => assert.deepEqual(readReviews([row("2027-03-01", { user_id: "other" })], ME), []));
check("newest week first, whatever the order of the rows", () =>
  assert.deepEqual(weeks(readReviews([row("2027-02-22"), row("2027-03-08"), row("2027-03-01")], ME)), ["2027-03-08", "2027-03-01", "2027-02-22"]));
check("a row without a summary or a real date is not shown", () => {
  assert.deepEqual(readReviews([row("2027-03-01", { review: { good: ["x"] } }), row("2027-03-01", { review: null }), row("2027-03-01", { review: "text" }), row(null), row("March")], ME), []);
});
check("wrong kinds are left out, the rest is shown", () => {
  const [r] = readReviews([row("2027-03-01", { review: { summary: " Hi. ", good: "no list", stand: [1, "", " ok ", null], last: 5, ideas: [null, { text: "no title" }, { title: "T" }], pick: { idea: 9, why: "x" } } })], ME);
  assert.deepEqual(r, { week: "2027-03-01", cleared: false, summary: "Hi.", good: [], stand: ["ok"], last: "", ideas: [{ title: "T", text: "" }], pick: null });
});
check("pick: none, 0, text and missing why", () => {
  const pick = (p) => readReviews([row("2027-03-01", { review: { ...full, pick: p } })], ME)[0].pick;
  for (const p of [undefined, null, {}, { idea: 0 }, { idea: "2" }, { idea: 1.5 }]) assert.equal(pick(p), null);
  assert.deepEqual(pick({ idea: 1 }), { title: "Idea one", why: "" });
});

const two = readReviews([row("2027-03-01"), row("2027-02-22")], ME);
check("the newest is on Today, the older one in Progress though it was never cleared", () => {
  assert.equal(cardReview(two, "2027-03-08").week, "2027-03-01");
  assert.deepEqual(weeks(pastReviews(two, "2027-03-08")), ["2027-02-22"]);
});
check("cleared: gone from Today, first in Progress, and the older one does not come back", () => {
  const l = readReviews([row("2027-03-01", { cleared_at: "2027-03-08T08:00:00Z" }), row("2027-02-22")], ME);
  assert.equal(cardReview(l, "2027-03-08"), null);
  assert.deepEqual(weeks(pastReviews(l, "2027-03-08")), ["2027-03-01", "2027-02-22"]);
});
check("stays through Sunday, out of date on the Monday when the next one is due", () => {
  assert.equal(cardReview(two, "2027-03-14").week, "2027-03-01");
  assert.equal(cardReview(two, "2027-03-15"), null);
  assert.deepEqual(weeks(pastReviews(two, "2027-03-15")), ["2027-03-01", "2027-02-22"]);
});
check("every review is in exactly one place on every day", () => {
  for (let d = 1; d <= 31; d++) {
    const day = `2027-03-${String(d).padStart(2, "0")}`, card = cardReview(two, day);
    assert.equal(pastReviews(two, day).length + (card ? 1 : 0), two.length);
  }
});
check("over new year and the change to summer time", () => {
  assert.equal(weekLabel("2026-12-28"), "28 Dec – 3 Jan");
  assert.equal(weekLabel("2027-03-22"), "22 Mar – 28 Mar");
  const l = readReviews([row("2027-03-22")], ME);
  assert.equal(cardReview(l, "2027-04-04").week, "2027-03-22");
  assert.equal(cardReview(l, "2027-04-05"), null);
});
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
