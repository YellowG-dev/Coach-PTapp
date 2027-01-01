// verify-intake-page.mjs — the client's intake page in headless Chromium, with
// the real supabase-js against a fake server (fixtures/fake-supabase.mjs).
// Step 10 Phase 4a. Needs `npm run build` first, because it loads ./styles.css.
//
//   node verify-intake-page.mjs           # must end "0 failed"
//   SHOTS=1 node verify-intake-page.mjs   # also writes the report's screenshots
//
// All answers here are made up. Never paste a real one: this repo is public.

import assert from "node:assert/strict";
import fs from "fs";
import { chromium, bundle, openPage, makeSession, checker } from "./fixtures/fake-supabase.mjs";
import { CONSENT_TEXTS, CONSENT_VERSION } from "./src/core/consent.js";
import { INTAKE_VERSION, cleanAnswers } from "./src/core/intake-questions.js";

const { check, finish } = checker();
const ME = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
const EMAIL = "testi@example.com", DRAFT = `ptAppIntake_draft_${ME}`;
const OUT = "briefs/reports/step10-phase4a";
if (process.env.SHOTS) fs.mkdirSync(OUT, { recursive: true });

const script = await bundle("src/intake-entry.jsx");
const browser = await chromium.launch();
const intake = (o = {}) => ({ client_id: ME, opened_at: "2026-12-27T10:00:00+00:00", submitted_at: null, closed_at: null, close_reason: null, answers: null, ...o });
const c1 = (o = {}) => ({ user_id: ME, code: "C1", text_version: CONSENT_VERSION, language: "fi", given_at: "2026-12-27T11:00:00+00:00", ended_at: null, end_reason: null, ...o });
const COACH = JSON.stringify({ sentinel: "coach session" });
const STORED = { goal1: "Kymppi alle tunnin", rhythm: "regular", types: ["yoga"], venue: "Koti", days: ["1"], injuries: "ei", restrictions: "ei" };

/** A fresh browser per case, so nothing leaks from one to the next. */
async function run({ signedIn = true, lang = "fi-FI", storage = {}, ...server }, fn) {
  const s = { tables: {}, rpc: {}, ...server };
  const o = await openPage(browser, {
    page: "intake.html", script, scriptName: "intake.js", server: s, locale: lang, viewport: { width: 390, height: 844 },
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
    storage: { ptAppCoach_auth: COACH, ...(signedIn ? { ptAppIntake_auth: JSON.stringify(makeSession(ME, EMAIL)) } : {}), ...storage },
  });
  o.page.setDefaultTimeout(4000);
  const called = (name) => s.calls.filter((c) => c.name === name);
  const sees = (text) => o.page.getByText(text).first().waitFor();
  const press = (name) => o.page.getByRole("button", { name, exact: true }).click();
  const shot = async (name) => { if (process.env.SHOTS) await o.page.screenshot({ path: `${OUT}/${name}.png` }); };
  const noForm = async () => assert.equal(await o.page.locator('[data-field], [role="progressbar"]').count(), 0, "the form is on screen");
  try {
    await fn({ ...o, s, called, sees, press, shot, noForm });
    assert.deepEqual(o.errors, []);
    assert.equal((await o.store()).ptAppCoach_auth, COACH, "Coach's session was touched");
    assert.ok(!o.logged.some((l) => /Kymppi|polvi/i.test(l)), "answers in the console");
  } finally { await o.ctx.close(); }
}

/** Fills steps 1–4 and stops on the last one. */
async function fillToLast({ page, press }) {
  await page.getByLabel("1. tavoite").fill("Kymppi alle tunnin");
  await press("Seuraava");
  await page.getByText("Säännöllisesti", { exact: true }).click();
  await page.getByText("Voima", { exact: true }).click();
  await press("Seuraava");
  await page.locator("#f-venue").fill("Kuntosali");
  await page.getByText("Ma", { exact: true }).click();
  await press("Seuraava");
  await page.locator("#f-injuries").fill("polvi arka");
  await page.locator("#f-restrictions").fill("ei");
  await press("Seuraava");
  await page.getByText("Vaihe 5/5").waitFor();
}

await check("signed out → sign-in; language follows the browser and the switch", () => run({ signedIn: false }, async ({ page, sees, noForm, called, shot }) => {
  await sees("Lähetä koodi"); await noForm(); await shot("1-sign-in-390");
  await page.getByRole("button", { name: "In English" }).click();
  await sees("Send code");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.equal(called("intakes").length, 0);
}));
await check("a browser in another language starts in English", () => run({ signedIn: false, lang: "sv-SE" }, ({ sees }) => sees("Send code")));

await check("code sign-in: no account is created, link returns here, session under ptAppIntake_auth", () =>
  run({ signedIn: false, tables: { intakes: [intake()] }, auth: { verify: () => [200, makeSession(ME, EMAIL)] } }, async ({ page, sees, press, called, store }) => {
    await page.getByLabel("Sähköposti").fill(EMAIL);
    await press("Lähetä koodi");
    await page.getByLabel("Koodi").fill("123 456");
    const otp = called("otp")[0];
    assert.equal(otp.body.create_user, false);
    assert.match(decodeURIComponent(otp.query), /redirect_to=https:\/\/coach\.yellowg\.fi\/intake\.html/);
    await press("Kirjaudu");
    await sees(CONSENT_TEXTS.C1.title_fi);
    assert.deepEqual([called("verify")[0].body.token, called("verify")[0].body.type], ["123456", "email"]);
    const ls = await store();
    assert.equal(JSON.parse(ls.ptAppIntake_auth).user.id, ME);
  }));
await check("an address that was not invited gets its own message; another failure does not", async () => {
  await run({ signedIn: false, auth: { otp: () => [422, { code: "otp_disabled", error_code: "otp_disabled", msg: "Signups not allowed for otp" }] } }, async ({ page, sees, press }) => {
    await page.getByLabel("Sähköposti").fill("x@example.com"); await press("Lähetä koodi");
    await sees("Tätä osoitetta ei ole kutsuttu. Tarkista osoite tai kysy Juhalta.");
  });
  await run({ signedIn: false, auth: { otp: () => [429, { code: "over_email_send_rate_limit", msg: "rate limit" }] } }, async ({ page, sees, press }) => {
    await page.getByLabel("Sähköposti").fill(EMAIL); await press("Lähetä koodi");
    await sees("Koodin lähetys ei onnistunut");
  });
});
await check("a wrong code says so and stays on the code screen", () =>
  run({ signedIn: false, auth: { verify: () => [403, { code: "otp_expired", msg: "Token has expired or is invalid" }] } }, async ({ page, sees, press }) => {
    await page.getByLabel("Sähköposti").fill(EMAIL); await press("Lähetä koodi");
    await page.getByLabel("Koodi").fill("000000"); await press("Kirjaudu");
    await sees("Kirjautuminen ei onnistunut"); assert.equal(await page.locator("#code").count(), 1);
  }));

for (const table of ["intakes", "consents"]) {
  await check(`failed read of ${table} → could not load, never the form; Retry recovers`, () =>
    run({ tables: { intakes: [intake()], consents: [c1()] }, fail: new Set([table]) }, async ({ s, sees, noForm, press }) => {
      await sees("Tietojasi ei voitu ladata"); await noForm();
      s.fail.clear(); await press("Yritä uudelleen"); await sees("Vaihe 1/5");
    }));
}
await check("no row → no open intake; another person's row is not taken for one's own", () =>
  run({ tables: { intakes: [intake({ client_id: OTHER, submitted_at: "2026-12-27T12:00:00Z", answers: STORED })], consents: [c1({ user_id: OTHER })] } }, async ({ sees, noForm, page }) => {
    await sees("Sinulle ei ole avointa alkukartoitusta."); await noForm();
    assert.equal(await page.getByRole("button", { name: "Peruuta suostumus" }).count(), 0);
  }));
await check("closed by withdrawal → says so, not that a programme is on its way", () =>
  run({ tables: { intakes: [intake({ closed_at: "2026-12-28T10:00:00Z", close_reason: "withdrawn" })], consents: [] } }, async ({ sees, noForm }) => {
    await sees("Suostumus on peruutettu ja vastauksesi on poistettu."); await noForm();
  }));
await check("closed → its own message, never the form", () =>
  run({ tables: { intakes: [intake({ closed_at: "2026-12-28T10:00:00Z", close_reason: "programme" })], consents: [c1()] } }, async ({ sees, noForm }) => {
    await sees("Kiitos, ohjelmasi on tekeillä tai valmis. Vastauksesi on poistettu."); await noForm();
  }));

await check("no C1 → consent screen; nothing is sent before the box is ticked", () =>
  run({ tables: { intakes: [intake()] } }, async ({ page, s, sees, noForm, called, press, shot }) => {
    s.rpc.give_consent = () => { s.tables.consents = [c1()]; return {}; };
    await sees(CONSENT_TEXTS.C1.fi); await noForm(); await shot("2-consent-390");
    assert.equal(await page.getByRole("checkbox").isChecked(), false);
    assert.equal(await page.getByRole("button", { name: "Jatka" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Peruuta suostumus" }).count(), 0);
    await page.getByRole("checkbox").check(); await press("Jatka");
    await sees("Vaihe 1/5");
    assert.deepEqual(called("give_consent").map((c) => c.body), [{ p_code: "C1", p_version: CONSENT_VERSION, p_language: "fi" }]);
    assert.equal(called("submit_intake").length, 0);
  }));
await check("outdated C1 → consent screen; a failed save keeps it there", () =>
  run({ tables: { intakes: [intake()], consents: [c1({ text_version: "old" })] }, fail: new Set(["give_consent"]) }, async ({ page, sees, noForm, press }) => {
    await sees(CONSENT_TEXTS.C1.title_fi);
    await page.getByRole("checkbox").check(); await press("Jatka");
    await sees("Suostumusta ei voitu tallentaa"); await noForm();
  }));

const open = { tables: { intakes: [intake()], consents: [c1()] } };
await check("Next is blocked by a missing required answer, shown at the field", () => run(open, async ({ page, press, sees }) => {
  await press("Seuraava");
  await sees("Vaihe 1/5");
  assert.match(await page.locator('[data-field="goal1"]').innerText(), /Vastaa tähän ennen kuin jatkat/);
  assert.equal(await page.locator("#f-goal1").getAttribute("aria-invalid"), "true");
  assert.equal(await page.evaluate(() => document.activeElement.id), "f-goal1");
}));
await check("inputs are labelled, at least 16 px and 44 px high; the page does not scroll sideways", () => run(open, async ({ page, press, sees, shot }) => {
  for (let step = 1; step <= 5; step++) {
    await sees(`Vaihe ${step}/5`);
    if (step === 2) await page.getByText("Juoksu", { exact: true }).click(); // opens the conditional questions
    if (step === 5) await page.getByText("Ravinto", { exact: true }).click();
    const bad = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll("main input, main textarea").forEach((el) => {
        if (!el.labels.length) out.push("no label: " + el.id);
        const box = el.classList.contains("sr-only") ? el.closest("label") : el;
        if (parseFloat(getComputedStyle(box).fontSize) < 16) out.push("small text: " + el.id);
        if (box.getBoundingClientRect().height < 44) out.push("small target: " + (el.id || el.value));
      });
      if (document.documentElement.scrollWidth > innerWidth) out.push("scrolls sideways");
      return out;
    });
    assert.deepEqual(bad, [], `step ${step}`);
    if (step === 2) await shot("3-form-step-390");
    if (step === 1) await page.locator("#f-goal1").fill("Kymppi");
    if (step === 2) await page.getByText("Vaihtelevasti", { exact: true }).click();
    if (step === 3) { await page.locator("#f-venue").fill("Koti"); await page.getByText("Ti", { exact: true }).click(); }
    if (step === 4) { await page.locator("#f-injuries").fill("ei"); await page.locator("#f-restrictions").fill("ei"); }
    if (step < 5) await press("Seuraava");
  }
}));
await check("a draft survives a reload, on the same step; Enter never sends", () => run(open, async (o) => {
  await fillToLast(o);
  await o.page.locator("#f-else").fill("Iltaisin paras aika");
  await o.page.getByText("Kehonkoostumusmittaus", { exact: true }).click();
  await o.page.locator("#f-testResults").press("Enter");
  await o.page.reload();
  await o.sees("Vaihe 5/5");
  assert.equal(await o.page.locator("#f-else").inputValue(), "Iltaisin paras aika");
  assert.equal(o.called("submit_intake").length, 0);
}));
await check("a failed Send keeps the draft and the form; the retry sends cleanAnswers and removes the draft", () =>
  run({ ...open, fail: new Set(["submit_intake"]) }, async (o) => {
    const { page, s, press, sees, called, store, shot } = o;
    s.rpc.submit_intake = () => "2026-12-27T13:00:00.123456+00:00";
    await fillToLast(o);
    await page.getByText("Ravinto", { exact: true }).click();
    await page.locator("#f-weight").fill("72,5");
    await page.locator("#f-height").fill("17"); // out of range
    await press("Lähetä");
    await sees("Anna luku väliltä 100–250."); assert.equal(called("submit_intake").length, 0);
    await page.locator("#f-height").fill("170");
    await press("Lähetä");
    await sees("Lähetys ei onnistunut");
    const draft = JSON.parse((await store())[DRAFT]);
    assert.equal(draft.answers.goal1, "Kymppi alle tunnin");
    assert.equal(await page.locator("#f-weight").inputValue(), "72,5");
    s.fail.clear();
    await press("Lähetä");
    await sees("Kiitos! Vastauksesi on lähetetty Juhalle. Voit muuttaa niitä, kunnes ohjelmasi on valmis."); await shot("4-sent-390");
    const sent = called("submit_intake").at(-1).body;
    assert.deepEqual(sent, { p_answers: cleanAnswers(draft.answers), p_version: INTAKE_VERSION, p_language: "fi" });
    assert.equal(sent.p_answers.weight, 72.5);
    assert.equal(DRAFT in (await store()), false);
  }));
await check("un-ticking a choice drops its follow-up answer; 'none' stands alone", () => run(open, async (o) => {
  const { page, s, press, sees, called } = o;
  s.rpc.submit_intake = () => "2026-12-27T13:00:00+00:00";
  await fillToLast(o);
  await page.getByText("Ravinto", { exact: true }).click();
  await page.locator("#f-weight").fill("80");
  await page.getByText("Ei mitään näistä", { exact: true }).click();
  assert.equal(await page.locator("#f-weight").count(), 0);
  await press("Lähetä"); await sees("Kiitos!");
  const a = called("submit_intake")[0].body.p_answers;
  assert.deepEqual(a.track, ["none"]); assert.equal("weight" in a, false);
}));

const sent = { tables: { intakes: [intake({ submitted_at: "2026-12-27T12:00:00+00:00", answers: STORED })], consents: [c1()] } };
await check("submitted → sent view; Edit loads the stored answers; an older draft is ignored", () =>
  run({ ...sent, storage: { [DRAFT]: JSON.stringify({ base: null, step: 2, answers: { goal1: "vanha" } }) } }, async ({ page, sees, press, noForm, called }) => {
    await sees("Kiitos! Vastauksesi on lähetetty"); await noForm();
    await press("Muokkaa vastauksia"); await sees("Vaihe 1/5");
    assert.equal(await page.locator("#f-goal1").inputValue(), STORED.goal1);
    await page.locator("#f-goal1").fill("Uusi tavoite");
    await page.reload();
    await sees("Sinulla on muutoksia, joita ei ole lähetetty."); // nothing lost, nothing sent
    await press("Muokkaa vastauksia");
    assert.equal(await page.locator("#f-goal1").inputValue(), "Uusi tavoite");
    assert.equal(called("submit_intake").length, 0);
  }));

await check("sign-out removes the draft and only this page's session", () => run(open, async ({ page, press, sees, store, called }) => {
  await page.locator("#f-goal1").fill("Kymppi");
  assert.ok(DRAFT in (await store()));
  await press("Kirjaudu ulos"); await sees("Lähetä koodi");
  assert.deepEqual(Object.keys(await store()), ["ptAppCoach_auth"]);
  assert.equal(called("withdraw_consent").length, 0);
}));
await check("withdraw asks first, then calls the rpc, removes the draft and signs out", () => run(open, async ({ page, press, sees, store, called }) => {
  await page.locator("#f-goal1").fill("Kymppi");
  await press("Peruuta suostumus");
  await sees("Suostumuksen peruuttaminen päättää valmennuksen.");
  await press("Älä peruuta"); assert.equal(called("withdraw_consent").length, 0);
  await press("Peruuta suostumus"); await press("Peruuta suostumus");
  await sees("Lähetä koodi");
  assert.deepEqual(called("withdraw_consent").map((c) => c.body), [{ p_code: "C1" }]);
  assert.deepEqual(Object.keys(await store()), ["ptAppCoach_auth"]);
}));
await check("a failed withdrawal says so and keeps the person signed in", () => run({ ...open, fail: new Set(["withdraw_consent"]) }, async ({ press, sees, store }) => {
  await press("Peruuta suostumus"); await press("Peruuta suostumus");
  await sees("Suostumusta ei voitu peruuttaa");
  assert.ok("ptAppIntake_auth" in (await store()));
}));

await browser.close();
finish();
