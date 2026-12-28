// Step 10 Phase 3: consents and the coaching end date on the Coach Overview.
// Run: node verify-consents.mjs      (node + the repo's esbuild, no network)
//
//   1. consentSummary / deletionDue / fmtDate (core/consent-view.js)
//   2. setCoachingEnd: the RPC it sends, and what it refuses before sending
//   3. loadAll: links carry ended_at, consents are read unfiltered (RLS
//      decides), grouped per person, and a consents failure degrades
//   4. The card, rendered through PersonPanel: paused client, self, end date

import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import { writeFileSync, unlinkSync } from "node:fs";

let passed = 0, failed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e.message).split("\n")[0]}`); }
};
const load = async (entry, opts = {}) => {
  const out = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node",
    loader: { ".jsx": "jsx" }, logLevel: "error", ...opts });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
// data.js reaches config.jsx through supabase.js; stubbed as verify-delete does.
const stub = {
  name: "stub-supabase",
  setup(b) {
    b.onResolve({ filter: /\/supabase\.js$/ }, () => ({ path: "supabase.js", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      contents: "export const getClient = () => null; export const currentUser = async () => null; export const onAuthChange = () => () => {}; export const sendMagicLink = async () => ({}); export const verifyCode = async () => ({}); export const signOut = async () => {}; export const isConfigured = () => false;",
      loader: "js",
    }));
  },
};

const { consentSummary, deletionDue, fmtDate } = await import("./src/core/consent-view.js");
const { CONSENT_VERSION } = await import("./src/core/consent.js");
const row = (code, o = {}) => ({ user_id: "c1", code, text_version: CONSENT_VERSION, language: "fi",
  given_at: "2026-11-28T10:00:00Z", ended_at: null, end_reason: null, ...o });

console.log("--- 1. display rules ---");
await check("no rows: both none", () => {
  const s = consentSummary([]);
  assert.equal(s.C1.status, "none"); assert.equal(s.C2.text, "none");
});
await check("current C1: given with its date", () => {
  const s = consentSummary([row("C1")]);
  assert.equal(s.C1.status, "given"); assert.equal(s.C1.text, "given 28.11.2026"); assert.equal(s.C1.tone, "good");
});
await check("active row on an older text: outdated, with the version", () => {
  const s = consentSummary([row("C1", { text_version: "2026-01-01-v0" })]);
  assert.equal(s.C1.status, "outdated"); assert.match(s.C1.text, /2026-01-01-v0/);
});
await check("withdrawn: withdrawn with the withdrawal date", () => {
  const s = consentSummary([row("C2", { ended_at: "2026-12-02T09:00:00Z", end_reason: "withdrawn" })]);
  assert.equal(s.C2.status, "withdrawn"); assert.equal(s.C2.text, "withdrawn 2.12.2026");
});
await check("superseded then current: given", () => {
  const s = consentSummary([row("C1", { text_version: "old", given_at: "2026-10-01T00:00:00Z", ended_at: "2026-11-28T10:00:00Z", end_reason: "superseded" }), row("C1")]);
  assert.equal(s.C1.status, "given");
});
await check("deletion due = end + 6 calendar months", () => {
  assert.equal(deletionDue("2026-11-29"), "2027-05-29");
  assert.equal(deletionDue("2026-12-15"), "2027-06-15");
  assert.equal(deletionDue("2026-07-01"), "2027-01-01");
});
await check("deletion due clamps a missing day to the month's end", () => {
  assert.equal(deletionDue("2026-08-31"), "2027-02-28");
  assert.equal(deletionDue("2027-08-31"), "2028-02-29"); // leap year
});
await check("deletion due: nothing for no or bad input", () => {
  assert.equal(deletionDue(null), null); assert.equal(deletionDue(""), null); assert.equal(deletionDue("29.11.2026"), null);
});
await check("a plain date formats without a timezone shift", () => assert.equal(fmtDate("2027-05-29"), "29.5.2027"));

console.log("--- 2. setCoachingEnd ---");
const { setCoachingEnd, loadAll } = await load("src/core/data.js", { plugins: [stub] });
const rpcClient = (error = null) => {
  const calls = [];
  return { calls, rpc: async (name, args) => { calls.push([name, args]); return { error }; } };
};
await check("sets the date through set_coaching_end", async () => {
  const c = rpcClient();
  const r = await setCoachingEnd("client-1", "2026-12-31", { client: c });
  assert.equal(r.ok, true);
  assert.deepEqual(c.calls, [["set_coaching_end", { p_client: "client-1", p_end: "2026-12-31" }]]);
});
await check("null clears it", async () => {
  const c = rpcClient();
  await setCoachingEnd("client-1", null, { client: c });
  assert.deepEqual(c.calls, [["set_coaching_end", { p_client: "client-1", p_end: null }]]);
});
await check("a bad date or no client is refused before any call", async () => {
  const c = rpcClient();
  assert.equal((await setCoachingEnd("client-1", "31.12.2026", { client: c })).ok, false);
  assert.equal((await setCoachingEnd(null, "2026-12-31", { client: c })).ok, false);
  assert.equal(c.calls.length, 0);
});
await check("a database refusal is passed back, not thrown", async () => {
  const r = await setCoachingEnd("x", "2026-12-31", { client: rpcClient({ message: "not your client" }) });
  assert.deepEqual(r, { ok: false, error: "not your client" });
});

console.log("--- 3. loadAll ---");
const ME = { id: "coach", email: "coach@example.com" };
function dataClient({ consentsError = null } = {}) {
  const log = [];
  const tables = {
    coach_links: [{ coach_id: "coach", client_id: "c1", sharing_enabled: false, ended_at: "2026-12-01" },
                  { coach_id: "coach", client_id: "c2", sharing_enabled: true, ended_at: null }],
    profiles: [{ id: "coach", display_name: "Coach" }, { id: "c2", display_name: "Two" }],
    consents: [row("C1", { user_id: "c1", ended_at: "2026-12-01T08:00:00Z", end_reason: "withdrawn" }),
               row("C1", { user_id: "c2" }), row("C1", { user_id: "coach" })],
  };
  return {
    log,
    from(table) {
      const entry = { table, select: null, filters: [] };
      log.push(entry);
      const q = {
        select(cols) { entry.select = cols; return q; },
        eq(...a) { entry.filters.push(["eq", ...a]); return q; },
        gte() { return q; }, order() { return q; },
        then(res, rej) {
          const error = table === "consents" ? consentsError : null;
          return Promise.resolve({ data: error ? null : tables[table] || [], error }).then(res, rej);
        },
      };
      return q;
    },
  };
}
await check("coach_links is read with ended_at", async () => {
  const c = dataClient();
  await loadAll(ME, { client: c });
  assert.match(c.log.find((e) => e.table === "coach_links").select, /\bended_at\b/);
});
await check("consents are read once, unfiltered (RLS decides)", async () => {
  const c = dataClient();
  await loadAll(ME, { client: c });
  const q = c.log.filter((e) => e.table === "consents");
  assert.equal(q.length, 1); assert.deepEqual(q[0].filters, []);
  assert.match(q[0].select, /text_version/);
});
await check("consents are grouped per person; roster carries the end date", async () => {
  const r = await loadAll(ME, { client: dataClient() });
  assert.equal(r.ok, true);
  assert.equal(r.consents.error, null);
  assert.deepEqual(Object.keys(r.consents.byUser).sort(), ["c1", "c2", "coach"]);
  const c1 = r.roster.find((p) => p.id === "c1");
  assert.equal(c1.endedAt, "2026-12-01"); assert.equal(c1.state, "paused");
  assert.equal(r.roster.find((p) => p.id === "c2").endedAt, null);
  assert.equal(r.roster.find((p) => p.isSelf).endedAt, undefined);
});
await check("a consents failure degrades: the dashboard still loads", async () => {
  const r = await loadAll(ME, { client: dataClient({ consentsError: { message: "relation does not exist" } }) });
  assert.equal(r.ok, true);
  assert.equal(r.consents.error, "relation does not exist");
  assert.deepEqual(r.consents.byUser, {});
});

console.log("--- 4. the card on the Overview ---");
// Packages stay external so the card renders with the same React as this test;
// a data: URL cannot resolve "react", so the bundle goes to a file beside
// node_modules for the import and is removed straight after.
const TMP = "./.verify-consents.tmp.mjs";
const appOut = await build({ entryPoints: ["src/app.jsx"], bundle: true, write: false, format: "esm", platform: "node",
  loader: { ".jsx": "jsx" }, logLevel: "error", plugins: [stub], packages: "external" });
writeFileSync(TMP, appOut.outputFiles[0].text);
let PersonPanel;
try { ({ PersonPanel } = await import(TMP)); } finally { unlinkSync(TMP); }
const render = (person, rows, extra = {}) =>
  renderToStaticMarkup(React.createElement(PersonPanel, { tab: "overview", person, ctx: null, consentRows: rows, onPublished: () => {}, ...extra }));
const paused = { id: "c1", name: "Client 1", isSelf: false, state: "paused", sharing: false, endedAt: "2026-12-01" };
await check("paused client: the sharing notice AND the consents card", () => {
  const html = render(paused, [row("C1", { user_id: "c1", ended_at: "2026-12-01T08:00:00Z", end_reason: "withdrawn" })]);
  assert.match(html, /Sharing is paused/);
  assert.match(html, /data-consent-card/);
  assert.match(html, /C1 coaching · withdrawn 1\.12\.2026/);
  assert.match(html, /C2 wearables · none/);
});
await check("end date set: date input holds it, deletion due shown", () => {
  const html = render(paused, []);
  assert.match(html, /type="date"[^>]*value="2026-12-01"/);
  assert.match(html, /Cloud data deletion due: <strong[^>]*>1\.6\.2027<\/strong>/);
});
await check("no end date: no deletion line, Clear disabled", () => {
  const html = render({ ...paused, endedAt: null, state: "ok", sharing: true }, [row("C1", { user_id: "c1" })]);
  assert.match(html, /C1 coaching · given 28\.11\.2026/);
  assert.doesNotMatch(html, /Cloud data deletion due/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Clear<\/button>/);
});
await check("the coach's own entry: consents shown, no end date field", () => {
  const html = render({ id: "coach", name: "Coach", isSelf: true, state: "ok", sharing: null }, [row("C1", { user_id: "coach" })]);
  assert.match(html, /data-consent-card/);
  assert.doesNotMatch(html, /type="date"/);
});
await check("a consents read error says so instead of 'none'", () => {
  const html = render(paused, [], { consentError: "relation does not exist" });
  assert.match(html, /Could not load consents: relation does not exist/);
  assert.doesNotMatch(html, /C1 coaching ·/);
});
await check("other tabs do not show the card", () => {
  const html = renderToStaticMarkup(React.createElement(PersonPanel, { tab: "log", person: { ...paused, state: "ok" }, ctx: null, total: 0, consentRows: [] }));
  assert.doesNotMatch(html, /data-consent-card/);
});

console.log(`\nverify-consents: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
