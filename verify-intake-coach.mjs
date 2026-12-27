// verify-intake-coach.mjs — inviting, the Intake card and the publishing
// warning, in headless Chromium: the real Coach app and the real supabase-js
// against a fake server (fixtures/fake-supabase.mjs). Step 10 Phase 4a.
// Needs `npm run build` first, because it loads ./styles.css.
//
//   node verify-intake-coach.mjs           # must end "0 failed"
//   SHOTS=1 node verify-intake-coach.mjs   # also writes the report's screenshots
//
// All answers here are made up. Never paste a real one: this repo is public.

import assert from "node:assert/strict";
import fs from "fs";
import { chromium, bundle, openPage, makeSession, checker } from "./fixtures/fake-supabase.mjs";
import { reviewRows } from "./src/core/intake-questions.js";

const { check, finish } = checker();
const COACH = "99999999-9999-4999-8999-999999999999";
const HAS = "11111111-1111-4111-8111-111111111111"; // has a programme
const NEW = "22222222-2222-4222-8222-222222222222"; // invited: no programme, no logs
const OUT = "briefs/reports/step10-phase4a";
if (process.env.SHOTS) fs.mkdirSync(OUT, { recursive: true });

const definition = JSON.parse(fs.readFileSync("./fixtures/programs.json", "utf8")).find((r) => /joonatan/i.test(r.name + r.id)).definition;
const EVIL = '<b>polvi</b><img src=x onerror="window.__hit=1">';
const ANSWERS = { goal1: "Kymppi alle tunnin", rhythm: "regular", types: ["strength"], venue: "Kuntosali", days: ["1", "3"], injuries: EVIL, restrictions: "ei" };
const row = (id, o = {}) => ({ client_id: id, opened_at: "2026-12-20T10:00:00+00:00", submitted_at: null, closed_at: null, close_reason: null, questions_version: null, language: null, answers: null, ...o });
const submitted = (id, o = {}) => row(id, { submitted_at: "2026-12-26T12:00:00+00:00", questions_version: "v", language: "fi", answers: ANSWERS, ...o });
const tables = (intakes) => ({
  coach_links: [HAS, NEW].map((client_id) => ({ coach_id: COACH, client_id, sharing_enabled: true, ended_at: null })),
  profiles: [{ id: COACH, display_name: "Valmentaja" }, { id: HAS, display_name: "Aino" }, { id: NEW, display_name: "Uuno" }],
  programs: [{ id: "aino-v1", name: "Aino v1", owner_id: COACH, assigned_to: HAS, effective_from: "2026-01-01", definition }],
  intakes,
});

const script = await bundle("src/entry.jsx");
const until = async (fn) => {
  for (let i = 0; i < 80; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("it never happened");
};
const browser = await chromium.launch();
async function run({ intakes = [], ...server }, fn) {
  const s = { tables: tables(intakes), rpc: {}, ...server };
  const o = await openPage(browser, {
    page: "index.html", script, scriptName: "bundle.js", server: s, viewport: { width: 1366, height: 900 },
    deviceScaleFactor: process.env.SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"],
    storage: { ptAppCoach_auth: JSON.stringify(makeSession(COACH, "coach@example.com")) },
  });
  o.page.setDefaultTimeout(4000);
  const called = (name) => s.calls.filter((c) => c.name === name);
  const go = async (id, tab) => {
    await o.page.evaluate((h) => { location.hash = h; }, `#/${id}/${tab}`);
    await o.page.locator(`[role="tab"][aria-selected="true"]`).waitFor();
  };
  const card = o.page.locator("[data-intake-card]");
  const shot = async (name, target = card) => { if (process.env.SHOTS) await target.screenshot({ path: `${OUT}/${name}.png` }); };
  try {
    await fn({ ...o, s, called, go, card, shot });
    assert.deepEqual(o.errors, []);
    const kept = JSON.stringify(await o.store()) + o.page.url() + o.logged.join();
    assert.doesNotMatch(kept, /Kymppi|polvi|uuno@/, "answers or a client's email in storage, URL or console");
  } finally { await o.ctx.close(); }
}

await check("intakes are read once, unfiltered (RLS decides)", () => run({}, async ({ go, card, called }) => {
  await go(HAS, "overview"); await card.waitFor();
  const q = called("intakes"); assert.equal(q.length, 1);
  assert.deepEqual([...new URLSearchParams(q[0].query).keys()], ["select"]);
}));
await check("a failed intake read is an error on the card, never a blank dashboard", () => run({ fail: new Set(["intakes"]) }, async ({ page, go, card }) => {
  await go(HAS, "overview");
  assert.match(await card.innerText(), /Could not load the intake: intakes failed/);
  assert.equal(await card.getByRole("button").count(), 0);
  await page.getByText("This week · planned vs done").waitFor();
}));
await check("not on the coach's own entry, and not while sharing is paused", () => run({}, async ({ page, s, go, card }) => {
  await go(COACH, "overview"); await page.locator("[data-consent-card]").waitFor(); assert.equal(await card.count(), 0);
  s.tables.coach_links[0].sharing_enabled = false;
  await page.reload(); await go(HAS, "overview");
  await page.getByText("Sharing is paused").waitFor(); assert.equal(await card.count(), 0);
}));
await check("never opened → Ask for an intake calls open_intake and reloads", () => run({}, async ({ page, s, go, card, called }) => {
  s.rpc.open_intake = ({ p_client }) => { s.tables.intakes = [row(p_client)]; };
  await go(HAS, "overview");
  assert.match(await card.innerText(), /Not asked for yet/);
  await page.getByRole("button", { name: "Ask for an intake" }).click();
  await card.getByText("Waiting for answers since 20.12.2026").waitFor();
  assert.deepEqual(called("open_intake").map((c) => c.body), [{ p_client: HAS }]);
  assert.equal(await card.getByRole("button").count(), 0); // no email known, so no message to copy
}));
await check("closed → reason and date, and it can be asked for again", () =>
  run({ intakes: [row(HAS, { closed_at: "2026-12-27T12:00:00+00:00", close_reason: "programme" })] }, async ({ go, card }) => {
    await go(HAS, "overview");
    assert.match(await card.innerText(), /Closed 27\.12\.2026 · programme published/);
    assert.equal(await card.getByRole("button", { name: "Ask for an intake" }).count(), 1);
  }));
await check("submitted → every asked question, dash for unanswered, client text never as HTML", () => run({ intakes: [submitted(HAS)] }, async ({ page, go, card, shot }) => {
  await go(HAS, "overview");
  assert.match(await card.innerText(), /Answers received 26\.12\.2026/);
  await card.getByText("Show answers").click();
  assert.equal(await card.locator("[data-answer]").count(), reviewRows(ANSWERS).length);
  assert.equal(await card.locator('[data-answer="15"] dd').innerText(), EVIL);
  assert.equal(await card.locator("b, img").count(), 0);
  assert.equal(await page.evaluate(() => window.__hit), undefined);
  assert.equal(await card.locator('[data-answer="26"] dd').innerText(), "—");
  assert.match(await card.locator('[data-answer="15"] dt').innerText(), /Exercises to avoid/);
}));
await check("Delete answers asks first, then calls close_intake", () => run({ intakes: [submitted(HAS)] }, async ({ s, go, card, called }) => {
  s.rpc.close_intake = () => { s.tables.intakes = [row(HAS, { closed_at: "2026-12-27T12:00:00+00:00", close_reason: "coach" })]; };
  await go(HAS, "overview");
  await card.getByRole("button", { name: "Delete answers" }).click();
  await card.getByRole("button", { name: "Cancel" }).click();
  assert.equal(called("close_intake").length, 0);
  await card.getByRole("button", { name: "Delete answers" }).click();
  await card.getByRole("button", { name: "Confirm" }).click();
  await card.getByText("answers deleted by you").waitFor();
  assert.deepEqual(called("close_intake").map((c) => c.body), [{ p_client: HAS }]);
}));

const INVITED = { ok: true, client_id: NEW, name: "Uuno", email: "uuno@example.com", intake_url: "https://coach.yellowg.fi/intake.html" };
await check("invite: one call on a double tap, the message can be copied, also from the card", () =>
  run({ intakes: [row(NEW)], fn: () => [200, INVITED], delay: 60 }, async ({ page, go, card, called, shot }) => {
    await page.getByRole("button", { name: "+ Invite a client" }).click();
    await page.getByLabel("First name").fill("Uuno");
    await page.getByLabel("Email").fill("uuno@example.com");
    await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent === "Invite"); b.click(); b.click(); });
    await page.locator('[data-message="fi"]').waitFor();
    assert.deepEqual(called("client-invite").map((c) => c.body), [{ email: "uuno@example.com", name: "Uuno" }]);
    const fi = "Hei Uuno! Tässä linkki alkukartoitukseen: https://coach.yellowg.fi/intake.html\nKirjaudu sähköpostiosoitteella uuno@example.com, niin saat koodin sähköpostiisi.\nVastaaminen vie noin 10 minuuttia. – Juha";
    await page.locator('[data-part="invite"]').getByRole("button", { name: "Copy" }).first().click();
    await page.getByText("Copied").first().waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), fi);
    await shot("6-invite", page.locator('[data-part="invite"]'));
    assert.equal(called("intakes").length, 2, "the list was not reloaded");
    await go(NEW, "overview");
    await card.getByRole("button", { name: "Copy message (EN)" }).click();
    await card.getByText("Copied").waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Hi Uuno! Here is the link/);
  }));
await check("invite: the function's own error text is shown and the form stays", () =>
  run({ fn: () => [409, { error: "That email already has an account. Nothing was changed." }] }, async ({ page }) => {
    await page.getByRole("button", { name: "+ Invite a client" }).click();
    await page.getByLabel("First name").fill("Uuno"); await page.getByLabel("Email").fill("uuno@example.com");
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await page.getByText("That email already has an account. Nothing was changed.").waitFor();
    assert.equal(await page.getByLabel("Email").inputValue(), "uuno@example.com");
  }));

// Publishing, by both routes. `prepare` ends with a passed check on screen.
const routes = {
  "Versions tab": async ({ page, go }) => {
    await go(HAS, "versions");
    await page.getByRole("button", { name: /Publish a new program version/ }).click();
    await page.locator("textarea").fill(JSON.stringify(definition));
    await page.getByRole("button", { name: "Check", exact: true }).click();
  },
  editor: async ({ page, go }) => {
    await go(HAS, "programme");
    await page.locator('[data-part="board"]').waitFor();
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const cell = page.locator('[data-part="board"] select').first();
    const now = await cell.inputValue();
    const other = await cell.locator("option").evaluateAll((os, v) => os.map((x) => x.value).find((x) => x !== v), now);
    await cell.selectOption(other);
    await page.getByRole("button", { name: "Check", exact: true }).click();
  },
};
for (const [name, prepare] of Object.entries(routes)) {
  await check(`${name}: Publish is disabled until the box is ticked`, () => run({ intakes: [submitted(HAS)] }, async (o) => {
    const { page, s, called, shot } = o;
    await prepare(o);
    const publish = page.getByRole("button", { name: "Publish", exact: true });
    await publish.waitFor();
    await page.getByText("Publishing deletes Aino's intake answers. Copy the injury and health details that matter into the programme first.").waitFor();
    assert.equal(await publish.isDisabled(), true);
    if (name === "editor") await shot("7-publish-warning", page.locator('[data-part="publish"]'));
    await page.getByLabel("I have copied what matters").check();
    assert.equal(await publish.isDisabled(), false);
    // The answers change while the box is ticked: nothing is published, the
    // new answers are loaded, and the box has to be ticked for them.
    s.tables.intakes = [submitted(HAS, { submitted_at: "2026-12-27T08:00:00+00:00" })];
    await publish.click();
    await page.getByText("New intake answers have arrived since you opened this page.").first().waitFor();
    await page.waitForFunction(() => document.querySelector('[data-part="intake-warning"] input')?.checked === false);
    assert.equal(called("programs").some((c) => c.body), false, "published over unseen answers");
    assert.equal(await publish.isDisabled(), true);
    await page.getByLabel("I have copied what matters").check();
    await publish.click();
    await until(() => called("programs").some((c) => c.body));
  }));
  await check(`${name}: answers that arrive after the page was opened stop publishing`, () => run({ intakes: [row(HAS)] }, async (o) => {
    const { page, s, called } = o;
    await prepare(o);
    s.tables.intakes = [submitted(HAS)];
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByLabel("I have copied what matters").waitFor();
    assert.equal(called("programs").some((c) => c.body), false);
  }));
  await check(`${name}: if the intake cannot be read, nothing is published`, () => run({ intakes: [row(HAS)] }, async (o) => {
    const { page, s, called } = o;
    await prepare(o);
    s.fail = new Set(["intakes"]);
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByText("Could not check whether new intake answers have arrived").first().waitFor();
    assert.equal(called("programs").some((c) => c.body), false);
  }));
  await check(`${name}: unaffected without a submitted intake`, () => run({ intakes: [row(HAS)] }, async (o) => {
    await prepare(o);
    const publish = o.page.getByRole("button", { name: "Publish", exact: true });
    await publish.waitFor();
    assert.equal(await publish.isDisabled(), false);
    assert.equal(await o.page.locator('[data-part="intake-warning"]').count(), 0);
    await publish.click();
    await until(() => o.called("programs").some((c) => c.body));
    // The question before publishing asks for dates only, never the answers.
    const asked = new URLSearchParams(o.called("intakes")[1].query);
    assert.equal(asked.get("select"), "submitted_at,closed_at"); assert.equal(asked.get("client_id"), `eq.${HAS}`);
  }));
}

await check("a new client without programme or logs renders on every tab", () => run({ intakes: [submitted(NEW)] }, async ({ page, go }) => {
  const expected = {
    overview: "No programme assigned", log: "No days logged yet", recovery: "Progress",
    programme: "This client has no programme version at all.", versions: "No programme versions",
  };
  for (const [tab, text] of Object.entries(expected)) {
    await go(NEW, tab);
    await page.locator("main").getByText(text).first().waitFor();
    const main = await page.locator("main").innerText();
    assert.doesNotMatch(main, /NaN|undefined|null|\[object|Invalid Date/, tab);
  }
  // The first programme goes in here until Phase 4b, so the warning must too.
  await page.getByRole("button", { name: /Publish a new program version/ }).click();
  await page.getByLabel("I have copied what matters").waitFor();
  await page.locator("textarea").fill(JSON.stringify(definition));
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  await publish.waitFor(); assert.equal(await publish.isDisabled(), true);
}));

if (process.env.SHOTS) {
  await run({ intakes: [submitted(HAS, { answers: { ...ANSWERS, injuries: "Vasen polvi arka alamäessä", lifts: "Kyykky ja maastaveto", rpe: "yes", minWeekday: 60 } })] }, async ({ go, card, shot }) => {
    await go(HAS, "overview"); await card.getByText("Show answers").click(); await shot("5-coach-card");
  }).catch((e) => { console.log("screenshot failed: " + e.message); process.exitCode = 1; });
}
await browser.close();
finish();
