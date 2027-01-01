// verify-first-programme-browser.mjs — a new client's first programme, from the
// start panel to the insert, in headless Chromium: the real Coach app and the
// real supabase-js against a fake server (fixtures/fake-supabase.mjs).
// Step 10 Phase 4b. Needs `npm run build` first, because it loads ./styles.css.
//
//   node verify-first-programme-browser.mjs           # must end "0 failed"
//   SHOTS=1 node verify-first-programme-browser.mjs   # also writes the report's screenshots
//
// The fake `programs` table here stores an insert the way Postgres `jsonb` does,
// with the keys of every object reordered. It still knows nothing about row
// security: that can only be checked live.
//
// All answers here are made up. Never paste a real one: this repo is public.

import assert from "node:assert/strict";
import fs from "fs";
import { chromium, bundle, openPage, makeSession, checker } from "./fixtures/fake-supabase.mjs";
import { CONSENT_VERSION } from "./src/core/consent.js";
import { validate } from "./src/core/program-schema.js";
import { blankProgramme, setDailyChecks, setProgramText } from "./src/core/first-programme.js";

const { check, finish } = checker();
const COACH = "99999999-9999-4999-8999-999999999999";
const HAS = "11111111-1111-4111-8111-111111111111"; // has a programme written by hand
const NEW = "22222222-2222-4222-8222-222222222222"; // invited: no programme, no logs
const KEY = `coachDraft_${NEW}`;
const OUT = "briefs/reports/step10-phase4b";
if (process.env.SHOTS) fs.mkdirSync(OUT, { recursive: true });

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
const START = day(30), TOMORROW = day(1);
const definition = JSON.parse(fs.readFileSync("./fixtures/programs.json", "utf8")).find((r) => r.id === "joonatan-2026-10").definition;
const EVIL = '<b>Testivamma</b><img src=x onerror="window.__hit=1">';
const ANSWERS = {
  goal1: "Testitavoite", rhythm: "regular", types: ["strength", "run", "other"], typesOther: "Testilaji <b>", venue: "Testisali", days: ["6", "1", "3"],
  start: START, injuries: EVIL, restrictions: "ei", dailyScale: "Testivaiva", track: ["weight", "sleep", "steps", "nutrition"],
};
const WORDS = /Testi(tavoite|laji|sali|vamma|vaiva)/; // the client's own words
const row = (o = {}) => ({ client_id: NEW, opened_at: "2026-12-20T10:00:00+00:00", submitted_at: null, closed_at: null, close_reason: null, questions_version: null, language: null, answers: null, ...o });
const submitted = (o = {}) => row({ submitted_at: "2026-12-26T12:00:00+00:00", questions_version: "v", language: "fi", answers: ANSWERS, ...o });
const c1 = (o = {}) => ({ user_id: NEW, code: "C1", text_version: CONSENT_VERSION, language: "fi", given_at: "2026-12-20T10:00:00+00:00", ended_at: null, end_reason: null, ...o });
const jsonb = (v) => Array.isArray(v) ? v.map(jsonb) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => [k, jsonb(v[k])])) : v;

const script = await bundle("src/entry.jsx");
const browser = await chromium.launch();
async function run({ intakes = [submitted()], programs = [], words = false }, fn) {
  const s = { rpc: {}, fail: new Set(), tables: {
    coach_links: [HAS, NEW].map((client_id) => ({ coach_id: COACH, client_id, sharing_enabled: true, ended_at: null })),
    profiles: [{ id: COACH, display_name: "Valmentaja" }, { id: HAS, display_name: "Aino" }, { id: NEW, display_name: "Päivi" }],
    programs: [{ id: "aino-v1", name: "Aino v1", owner_id: COACH, assigned_to: HAS, effective_from: "2026-01-01", definition }, ...programs],
    consents: [c1()], intakes,
  } };
  const o = await openPage(browser, {
    page: "index.html", script, scriptName: "bundle.js", server: s, viewport: { width: 1366, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1,
    storage: { ptAppCoach_auth: JSON.stringify(makeSession(COACH, "coach@example.com")) },
  });
  const { page } = o;
  page.setDefaultTimeout(4000);
  const inserts = [];
  await page.route(/\/rest\/v1\/programs/, async (route) => {
    const req = route.request(), cors = { "access-control-allow-origin": "*" };
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      inserts.push(body);
      s.tables.programs = [...s.tables.programs, jsonb(body)];
      // The database trigger: publishing deletes the submitted answers.
      s.tables.intakes = s.tables.intakes.map((r) => ({ ...r, answers: null, closed_at: "2026-12-28T12:00:00+00:00", close_reason: "programme" }));
      return route.fulfill({ status: 201, headers: cors, json: { id: body.id, name: body.name, effective_from: body.effective_from } });
    }
    if (req.method() === "DELETE") {
      const id = new URL(req.url()).searchParams.get("id").slice(3);
      const gone = s.tables.programs.filter((r) => r.id === id);
      s.tables.programs = s.tables.programs.filter((r) => r.id !== id);
      return route.fulfill({ status: 200, headers: cors, json: gone.map((r) => ({ id: r.id, effective_from: r.effective_from })) });
    }
    return route.fallback();
  });
  const go = async (id, tab) => {
    await page.evaluate((h) => { location.hash = h; }, `#/${id}/${tab}`);
    await page.locator('[role="tab"][aria-selected="true"]').waitFor();
  };
  const part = (name) => page.locator(`[data-part="${name}"]`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const draft = async () => JSON.parse((await o.store())[KEY] || "null");
  const shot = async (name, target) => { if (process.env.SHOTS) await target.screenshot({ path: `${OUT}/${name}.png` }); };
  try {
    await fn({ ...o, s, inserts, go, part, button, draft, shot });
    assert.deepEqual(o.errors, []);
    assert.equal(await page.evaluate(() => window.__hit), undefined, "client text ran as HTML");
    const kept = JSON.stringify(await o.store()) + page.url() + o.logged.join();
    if (!words) assert.doesNotMatch(kept, WORDS, "an intake answer in storage, URL or console");
  } finally { await o.ctx.close(); }
}

/** Start panel → workspace, with the one thing the intake cannot give: the step target. */
async function startUp({ go, part, button }, { steps = true } = {}) {
  await go(NEW, "programme");
  await part("start").waitFor();
  if (steps) await part("start").getByLabel("Daily step target").fill("8000");
  await button("Start").click();
  await part("board").waitFor();
}
const slotBox = (page, label) => page.locator('[data-part="library"] > div').filter({ has: page.locator(`p:text-is("${label}")`) });
async function addSession({ page, part, button }, slot, name, exercise) {
  const box = slotBox(page, slot);
  await box.getByRole("button", { name: "+ Add block" }).click();
  await box.getByLabel("New block label").fill(name);
  await box.getByRole("button", { name: "Add", exact: true }).click();
  await box.locator('[data-card="library"]').filter({ hasText: name }).click();
  if (!exercise) return;
  await button("Add new").click();
  await part("block").getByLabel("Name", { exact: true }).last().fill(exercise);
  await part("block").getByRole("button", { name: "Add", exact: true }).click();
  await part("block").locator(`input[value="${exercise}"]`).waitFor();
}
/** Places a block through the Table view: the select of `slot` on `dow`. */
async function place({ page, button }, slot, dow, name) {
  if (await button("Table").count()) await button("Table").click();
  await page.locator(`[data-dow="${dow}"] label`).filter({ has: page.locator(`span:text-is("${slot}")`) }).locator("select").selectOption({ label: name });
}
/** place() fills Week A (the table always starts there), whatever week the effective date falls in. */
const copyWeek = ({ button }) => button("Make Week B same as A").first().click();
async function build(o) {
  await startUp(o);
  await addSession(o, "Strength", "Full body", "Kyykky");
  await addSession(o, "Run", "Easy run");
  await o.button("Add watch fields").click();
  await o.part("block").getByText("run-hr-max · number").waitFor();
  await place(o, "strength", "1", "Full body");
  await place(o, "run", "3", "Easy run");
  await copyWeek(o);
}

await check("new client → ticked from the intake → built → checked → one insert with the expected row", () => run({}, async (o) => {
  const { page, go, part, button, inserts, shot } = o;
  await go(NEW, "programme");
  const start = part("start");
  await page.getByText("First programme for Päivi").waitFor();
  const ticked = (at) => at.locator("label:has(input:checked)").allInnerTexts();
  assert.deepEqual(await ticked(part("start-slots")), ["Strength", "Run"]);
  assert.deepEqual(await ticked(part("start-checks")), ["Weight", "Sleep", "Steps"]);
  await start.getByText("Also asked for: Testilaji <b>. Add it as a custom slot in the editor.").waitFor();
  await start.getByText("The client would like to follow daily: Testivaiva").waitFor();
  await start.getByText("Nutrition targets are not available here yet.").waitFor();
  assert.equal(await start.locator('input[type="date"]').inputValue(), START);
  assert.equal(await button("Start").isDisabled(), true, "Start without a step target");
  await start.getByLabel("Daily step target").fill("8000");
  await start.getByLabel("Pain (1–5)").check();
  assert.equal(await button("Start").isDisabled(), true, "Start without a pain name");
  await start.getByLabel("Name of the pain scale").fill("Kipu tänään");
  assert.equal(await button("Start").isDisabled(), false);
  await shot("1-start-panel", page.locator("main"));
  await start.getByLabel("Strength").uncheck(); await start.getByLabel("Run", { exact: true }).uncheck();
  assert.equal(await button("Start").isDisabled(), true, "Start without a slot");
  await start.getByLabel("Strength").check(); await start.getByLabel("Run", { exact: true }).check();
  await button("Start").click();
  await part("board").waitFor();
  assert.match(await page.locator("main").innerText(), /Publishing saves Päivi's first programme\. They see it once their app is set up\./);
  assert.doesNotMatch(await page.locator("main").innerText(), /Publishing changes/);
  assert.equal(await part("publish").locator('input[type="date"]').inputValue(), START);

  // The answers next to the week: closed, plain text.
  const notes = part("intake-notes");
  await notes.getByText("Can train: Mon, Wed, Sat").waitFor();
  assert.equal(await notes.locator("details[open]").count(), 0);
  await notes.getByText("Intake answers").click();
  assert.equal(await notes.locator('[data-answer="15"] dd').innerText(), EVIL);
  assert.equal(await page.locator("main b, main img").count(), 0);
  await notes.getByText("Intake answers").click();

  await addSession(o, "Strength", "Full body", "Kyykky");
  await addSession(o, "Run", "Easy run");
  await button("Add watch fields").click();
  await part("block").getByText("run-hr-max · number").waitFor();
  assert.equal(await button("Add watch fields").count(), 0);
  // Nothing is marked as changed: everything is new.
  assert.deepEqual(await page.locator('[data-card="library"]').evaluateAll((els) => [...new Set(els.map((e) => e.style.getPropertyValue("--edge")))].includes("#4CB6C4")), false);
  await place(o, "strength", "1", "Full body"); await place(o, "run", "3", "Easy run");
  await button("Check").click();
  await part("publish").getByText("Week B has no sessions. Use “Make Week B same as A”.").waitFor();
  assert.equal(await button("Publish").count(), 0);
  await copyWeek(o);
  const text = page.getByLabel("Goals and limits (the client sees this)");
  await text.fill("Kymppi kesällä\n"); await text.press("End"); await text.pressSequentially("\nEi hyppyjä");
  assert.equal(await text.inputValue(), "Kymppi kesällä\n\nEi hyppyjä", "typing was disturbed");
  await part("program-text").getByText("Saved only in this browser until you publish or discard.").waitFor();
  const changes = await part("publish").innerText();
  for (const line of ["Session type added: Run", "Daily checks: added Weight, Sleep, Steps, Pain, Notes", "Program tab text changed"]) assert.ok(changes.includes(line), line);
  assert.doesNotMatch(changes, /Kipu tänään|hyppyjä/);
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await shot("2-workspace", page.locator("main"));

  await button("Check").click();
  const publish = button("Publish");
  await publish.waitFor();
  assert.equal(await publish.isDisabled(), true, "Publish before the box is ticked");
  await shot("3-publish-panel", part("publish"));
  await page.getByLabel("I have copied what matters").check();
  await publish.click();
  const id = `paivi-${START.slice(0, 7)}`;
  await page.getByText(`Published ${id}, effective ${START}.`).waitFor();
  assert.doesNotMatch(await page.locator("main").innerText(), /re-scored/);
  assert.equal(inserts.length, 1);
  const { definition: d, ...rest } = inserts[0];
  assert.deepEqual(rest, { id, owner_id: COACH, name: `Päivi — effective ${START}`, assigned_to: NEW, effective_from: START });
  assert.deepEqual(validate(d), { ok: true, errors: [], warnings: [] });
  assert.equal(d.id, "paivi"); assert.equal(d.clientName, "Päivi"); assert.deepEqual(d.slots, ["strength", "run"]);
  assert.deepEqual(d.schedule.A, d.schedule.B); assert.equal(d.schedule.A["1"].strength, "full-body"); assert.equal(d.schedule.A["3"].run, "easy-run");
  assert.deepEqual(d.daily[0].tasks.map((t) => t.id), ["chk-weigh", "chk-sleep", "chk-walk", "chk-pain", "chk-notes"]);
  assert.deepEqual(d.programView.map((c) => c.title), ["Goals and limits", "The week", "Strength", "Run"]);
  assert.deepEqual(d.programView[0].body.map((p) => p.text), ["Kymppi kesällä", "Ei hyppyjä"]);
  assert.equal(await o.draft(), null, "the draft is still there after publishing");

  // Read back with reordered keys: the version has not started, and the boxes still work.
  await page.getByText(`(Starts ${START})`).waitFor();
  await part("daily-checks").getByLabel("Weight").waitFor();
  assert.equal(await part("daily-checks").getByLabel("Name of the pain scale").inputValue(), "Kipu tänään");
  assert.equal(await page.getByLabel("Goals and limits (the client sees this)").inputValue(), "Kymppi kesällä\nEi hyppyjä");
  assert.match(await part("publish").innerText(), /No changes/);
}));

await check("newer answers stop publishing, and the new ones have to be ticked", () => run({}, async (o) => {
  const { page, s, button, inserts, part } = o;
  await build(o);
  await button("Check").click();
  await page.getByLabel("I have copied what matters").check();
  s.tables.intakes = [submitted({ submitted_at: "2026-12-27T08:00:00+00:00" })];
  await button("Publish").click();
  await page.getByText("New intake answers have arrived since you opened this page.").waitFor();
  await page.waitForFunction(() => document.querySelector('[data-part="intake-warning"] input')?.checked === false);
  assert.equal(inserts.length, 0); assert.equal(await button("Publish").isDisabled(), true);
  assert.equal(await part("board").count(), 1, "the draft was lost");
}));

await check("reload mid-way → Resume brings back the draft and its date; Discard removes it", () => run({}, async (o) => {
  const { page, go, part, button, draft } = o;
  await startUp(o);
  assert.equal((await draft()).baseId, "(first)"); // saved from the start
  await addSession(o, "Strength", "Full body", "Kyykky");
  const later = day(45);
  await part("publish").locator('input[type="date"]').fill(later);
  await page.waitForFunction(([k, d]) => JSON.parse(localStorage.getItem(k)).when === d, [KEY, later]);
  const before = await draft();
  await page.reload(); await go(NEW, "programme");
  await button("Resume draft").waitFor();
  assert.equal(await part("start").count(), 0);
  await button("Resume draft").click();
  await part("library").getByText("Full body").first().waitFor();
  assert.equal(await part("publish").locator('input[type="date"]').inputValue(), later);
  assert.deepEqual((await draft()).draft, before.draft);
  await page.reload(); await go(NEW, "programme");
  await button("Discard").click();
  await part("start").waitFor();
  assert.equal(await draft(), null);
  await page.reload(); await go(NEW, "programme");
  await part("start").waitFor();
}));

for (const [name, intakes] of [["no intake", []], ["an intake that has not been sent", [row()]]]) {
  await check(`${name} → nothing ticked, and it still works`, () => run({ intakes }, async (o) => {
    const { page, go, part, button, inserts } = o;
    await go(NEW, "programme");
    await part("start").getByText("There are no intake answers, so nothing is ticked.").waitFor();
    assert.equal(await part("start").locator("input:checked").count(), 0);
    assert.equal(await part("start").locator('input[type="date"]').inputValue(), TOMORROW);
    await part("start").getByLabel("Ski").check();
    await button("Start").click();
    await part("board").waitFor();
    assert.equal(await part("intake-notes").count(), 0);
    await place(o, "ski", "6", "XC-Classic");
    await copyWeek(o);
    await button("Check").click(); await button("Publish").click();
    await page.getByText(/^Published paivi-/).waitFor();
    assert.equal(inserts.length, 1); assert.ok(!JSON.stringify(inserts[0].definition.programView).includes("Goals"));
  }));
}
await check("an intake that could not be loaded is said, not shown as missing", () => run({}, async ({ page, s, go, part }) => {
  s.fail = new Set(["intakes"]);
  await page.reload(); await go(NEW, "programme");
  await part("start").getByText("Could not load the intake: intakes failed").waitFor();
}));

await check("starts later → the editor opens it; deleted in Versions → the saved draft resumes", () => run({}, async (o) => {
  const { page, go, part, button, inserts } = o;
  await build(o);
  await button("Check").click(); await page.getByLabel("I have copied what matters").check(); await button("Publish").click();
  await page.getByText(/^Published paivi-/).waitFor();
  await page.reload(); await go(NEW, "programme");
  await page.getByText(`(Starts ${START})`).waitFor();
  await page.getByRole("button", { name: "What can be edited here" }).click();
  await page.getByText("To change it from the same date: edit here, delete the version in Versions, then come back and resume the draft.").waitFor();
  // The same date is refused while the version is there.
  await part("daily-checks").getByLabel("Energy (1–5)").check();
  await part("publish").getByText("Daily checks: added Energy").waitFor();
  await button("Check").click();
  await part("publish").getByText(`Päivi already has a version effective ${START}.`).waitFor();
  assert.equal(await button("Publish").count(), 0);
  await go(NEW, "versions");
  await button("Delete version").click(); await button("Confirm").click();
  await page.getByText("No programme versions").waitFor();
  await go(NEW, "programme");
  await button("Resume draft").click();
  await part("board").waitFor();
  await page.getByText("First programme for Päivi").waitFor();
  assert.equal(await part("publish").locator('input[type="date"]').inputValue(), START);
  assert.equal(await part("daily-checks").getByLabel("Energy (1–5)").isChecked(), true);
  await button("Check").click(); await button("Publish").click();
  await page.getByText(/^Published paivi-/).waitFor();
  assert.equal(inserts.length, 2); assert.equal(inserts[1].effective_from, START);
  assert.ok(inserts[1].definition.daily[0].tasks.some((t) => t.id === "chk-energy"));
}));
await check("published by someone else meanwhile → the first draft cannot be resumed", () => run({}, async (o) => {
  const { page, s, go, button, draft } = o;
  await startUp(o);
  s.tables.programs.push({ id: "other", name: "Muu", owner_id: COACH, assigned_to: NEW, effective_from: "2026-12-01", definition });
  await page.reload(); await go(NEW, "programme");
  await page.getByText("it cannot be resumed").waitFor();
  assert.equal(await button("Resume draft").count(), 0);
  await button("Discard").click(); assert.equal(await draft(), null);
}));

await check("a check that is not filled in blocks Check; the boxes write the draft", () => run({}, async (o) => {
  const { part, button, draft } = o;
  await startUp(o);
  const box = part("daily-checks");
  const ids = async () => (await draft()).draft.daily[0].tasks.map((t) => t.id);
  await box.getByLabel("Pain (1–5)").check();
  await part("publish").getByText("A daily check is ticked but not filled in.").waitFor();
  assert.equal(await button("Check").isDisabled(), true);
  await box.getByLabel("Name of the pain scale").fill("Kipu");
  assert.equal(await button("Check").isDisabled(), false);
  assert.deepEqual(await ids(), ["chk-weigh", "chk-sleep", "chk-walk", "chk-pain", "chk-notes"]);
  await box.getByLabel("Daily step target").fill("");
  assert.equal(await button("Check").isDisabled(), true);
  await box.getByLabel("Daily step target").fill("9500");
  assert.equal((await draft()).draft.daily[0].tasks[2].name, "Walk 9,500 steps");
  await box.getByLabel("Alcohol").check();
  await box.getByLabel("Chart line").selectOption("7");
  assert.equal((await draft()).draft.tracking.numbers.at(-1).reference, 7);
  await box.getByLabel("Weight").uncheck(); await box.getByLabel("Steps", { exact: true }).uncheck();
  assert.deepEqual(await ids(), ["chk-sleep", "chk-pain", "chk-alcohol", "chk-notes"]);
}));

await check("a programme written by hand: no boxes, and an edit leaves its daily checks and Program tab alone", () => run({ intakes: [] }, async (o) => {
  const { page, go, part, button, inserts } = o;
  await go(HAS, "programme");
  await part("daily-checks").getByText("Daily checks in this programme are edited by hand.").waitFor();
  await part("program-text").getByText("The Program tab in this programme is edited by hand.").waitFor();
  assert.equal(await part("daily-checks").locator("input").count(), 0); assert.equal(await part("program-text").locator("textarea").count(), 0);
  await page.getByText("Publishing changes Aino's app.").waitFor();
  await part("block").getByLabel("Subtitle").fill("Uusi");
  await button("Check").click(); await button("Publish").click();
  await page.getByText(/The days above have been re-scored\./).waitFor();
  for (const k of ["daily", "tracking", "programView"]) assert.deepEqual(inserts[0].definition[k], definition[k], k);
}));

// A draft can hold injury details, so it leaves the browser with the consent.
const tidy = {
  "C1 ended → the draft is gone": [(s) => { s.tables.consents = [c1({ ended_at: "2026-12-29T10:00:00+00:00", end_reason: "withdrawn" })]; s.tables.coach_links[1].sharing_enabled = false; }, false],
  "off the roster → the draft is gone": [(s) => { s.tables.coach_links.pop(); }, false],
  "the consents could not be read → the draft stays": [(s) => { s.tables.coach_links.pop(); s.fail = new Set(["consents"]); }, true],
  "the load failed → the draft stays": [(s) => { s.tables.coach_links.pop(); s.fail = new Set(["programs"]); }, true],
  "sharing only paused → the draft stays": [(s) => { s.tables.coach_links[1].sharing_enabled = false; }, true],
};
for (const [name, [change, stays]] of Object.entries(tidy)) {
  await check(name, () => run({}, async (o) => {
    await startUp(o);
    assert.ok(await o.draft());
    change(o.s);
    await o.page.reload();
    await o.page.getByText(name.startsWith("the load failed") ? "programs failed" : "Coach dashboard").first().waitFor();
    assert.equal(Boolean(await o.draft()), stays);
  }));
}
await check("the coach's own words are kept in the draft, also when they repeat the intake", () => run({ words: true }, async (o) => {
  await startUp(o);
  await o.page.getByLabel("Goals and limits (the client sees this)").fill("Testitavoite");
  assert.match(JSON.stringify(await o.draft()), /Testitavoite/);
}));
const waiting = { id: "paivi-x", name: "Päivi x", owner_id: COACH, assigned_to: NEW, effective_from: START,
  definition: jsonb(setProgramText(setDailyChecks(blankProgramme({ id: "paivi", clientName: "Päivi", slots: ["run", "ski"] }), { weight: true, energy: true }), "Teksti")) };
await check("a client whose first programme has not started renders on every tab", () => run({ intakes: [], programs: [waiting] }, async ({ page, go, part }) => {
  for (const tab of ["overview", "log", "recovery", "versions", "programme"]) {
    await go(NEW, tab);
    assert.doesNotMatch(await page.locator("main").innerText(), /NaN|undefined|\[object|Invalid Date/, tab);
  }
  await part("board").waitFor();
  assert.equal(await part("daily-checks").getByLabel("Energy (1–5)").isChecked(), true);
}));

await browser.close();
finish();
