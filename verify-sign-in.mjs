// verify-sign-in.mjs — signing in to Coach with the emailed 6-digit code, in
// headless Chromium: the real app and the real supabase-js against a fake
// server (fixtures/fake-supabase.mjs). Added 27 Dec 2026, when a company mail
// filter was found to open sign-in links and use up the code with them.
//
//   node verify-sign-in.mjs           # must end "0 failed"
//   SHOT=<file> node verify-sign-in.mjs   # also saves the code step at 390 px

import assert from "node:assert/strict";
import { chromium, bundle, openPage, makeSession, checker } from "./fixtures/fake-supabase.mjs";

const { check, finish } = checker();
const COACH = "99999999-9999-4999-8999-999999999999";
const EMAIL = "coach@example.com";
const ok = () => [200, makeSession(COACH, EMAIL)];
const script = await bundle("src/entry.jsx");
const browser = await chromium.launch();

async function run({ auth = {}, storage = {} }, fn) {
  const s = { tables: { profiles: [{ id: COACH, display_name: "Valmentaja" }] }, auth: { otp: () => [200, {}], ...auth } };
  const o = await openPage(browser, { page: "index.html", script, scriptName: "bundle.js", server: s, storage, viewport: { width: 390, height: 700 } });
  o.page.setDefaultTimeout(4000);
  const called = (n) => s.calls.filter((c) => c.name === n);
  const button = (name) => o.page.getByRole("button", { name, exact: true });
  const askCode = async (email = EMAIL) => { await o.page.getByLabel("Email").fill(email); await button("Send code").click(); };
  const codeField = o.page.getByLabel(/6-digit code/);
  try { await fn({ ...o, s, called, button, askCode, codeField }); assert.deepEqual(o.errors, []); }
  finally { await o.ctx.close(); }
}

await check("email → code → signed in; no account is ever created", () => run({ auth: { verify: ok } }, async ({ page, called, button, askCode, codeField, store }) => {
  await askCode(` ${EMAIL} `);
  await codeField.waitFor();
  assert.equal(called("otp")[0].body.email, EMAIL);
  assert.equal(called("otp")[0].body.create_user, false);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await codeField.fill("123 456");
  await button("Sign in").click();
  await page.getByText("+ Invite a client").waitFor();
  const { email, token, type } = called("verify")[0].body;
  assert.deepEqual([email, token, type], [EMAIL, "123456", "email"]);
  const keys = Object.keys(await store());
  assert.ok(keys.includes("ptAppCoach_auth") && !keys.includes("ptAppIntake_auth"), keys.join());
}));
await check("Enter works in both fields", () => run({ auth: { verify: ok } }, async ({ page, codeField }) => {
  await page.getByLabel("Email").fill(EMAIL); await page.keyboard.press("Enter");
  await codeField.fill("123456"); await codeField.press("Enter");
  await page.getByText("+ Invite a client").waitFor();
}));
await check("fewer than six digits cannot be sent; letters are dropped", () => run({}, async ({ called, button, askCode, codeField }) => {
  await askCode(); await codeField.fill("12a45");
  assert.equal(await codeField.inputValue(), "1245");
  assert.equal(await button("Sign in").isDisabled(), true);
  await codeField.press("Enter");
  assert.equal(called("verify").length, 0);
}));
await check("a used or wrong code says so, and a new one can be asked for", () =>
  run({ auth: { verify: () => [403, { code: "otp_expired", error_code: "otp_expired", msg: "Token has expired or is invalid" }] } }, async ({ page, called, button, askCode, codeField }) => {
    await askCode(); await codeField.fill("123456"); await button("Sign in").click();
    await page.getByText("That code did not work").waitFor();
    await button("Change the address or get a new code").click();
    assert.equal(await page.getByLabel("Email").inputValue(), EMAIL);
    await button("Send code").click(); await codeField.waitFor();
    assert.equal(called("otp").length, 2); assert.equal(await codeField.inputValue(), "");
  }));
await check("a refused address stays on the email step with the reason", () =>
  run({ auth: { otp: () => [422, { code: "otp_disabled", error_code: "otp_disabled", msg: "Signups not allowed for otp" }] } }, async ({ page, askCode, codeField }) => {
    await askCode("who@example.com"); await page.getByText("Signups not allowed for otp").waitFor(); assert.equal(await codeField.count(), 0);
  }));
await check("someone already signed in never sees the sign-in screen", () =>
  run({ storage: { ptAppCoach_auth: JSON.stringify(makeSession(COACH, EMAIL)) } }, async ({ page, called }) => {
    await page.getByText("+ Invite a client").waitFor(); assert.equal(called("otp").length, 0);
  }));
await check("the link from an email sent before the template change still works", () => run({}, async ({ page }) => {
  const x = makeSession(COACH, EMAIL);
  await page.route("**/auth/v1/user", (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify(x.user) }));
  await page.goto("https://coach.yellowg.fi/blank");
  await page.goto(`https://coach.yellowg.fi/index.html#access_token=${x.access_token}&refresh_token=r&expires_in=3600&expires_at=${x.expires_at}&token_type=bearer&type=magiclink`);
  await page.getByText("+ Invite a client").waitFor();
}));

await browser.close();
finish();
