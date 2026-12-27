// test-wearable-sync-c2.mjs — runs the REAL wearable-sync source (types
// stripped by esbuild) against fakes and checks the consent gate added in v10
// (Step 10 Phase 3, 29 Nov 2026): no active C2 → nothing is fetched.
//
//   node test-wearable-sync-c2.mjs          # must end "0 failed"
//   node test-wearable-sync-c2.mjs <path>   # run against another copy (e.g. v9)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";

const src = fs.readFileSync(process.argv[2] || "supabase/functions/wearable-sync/index.ts", "utf8");
let js = transformSync(src, { loader: "ts", format: "esm" }).code;
js = js
  .replace(/^import \{ createClient \}.*supabase-js.*$/m, "const createClient = (...a) => globalThis.__createClient(...a);")
  .replace(/^import \{[^}]*\} from "\.\/shared\.ts";$/m,
    "const { CORS, VENDORS, admin, freshAccessToken, json, ANON_KEY, SUPABASE_URL, SERVICE_KEY } = globalThis.__shared;")
  .replace("Deno.serve(", "globalThis.__handler = (");
assert.ok(!/^import /m.test(js), "an import was left unstubbed");
const built = path.join(os.tmpdir(), `wearable-sync-c2-built-${process.pid}.mjs`);
fs.writeFileSync(built, js);

// ---- fakes ---------------------------------------------------------------
const SERVICE = "service-key";
let jwtUser = "u1";
let consentRows = [];
let consentError = null;
let tokenRequests = [];

globalThis.__createClient = () => ({
  auth: { getUser: async () => ({ data: { user: jwtUser ? { id: jwtUser } : null } }) },
});

const db = {
  from(name) {
    const f = {};
    const q = {
      select() { return q; },
      eq(c, v) { f[c] = v; return q; },
      is(c, v) { f[c] = v; return q; },
      limit() {
        assert.equal(name, "consents", "only the consent read may happen before the gate");
        if (consentError) return Promise.resolve({ data: null, error: { message: consentError } });
        return Promise.resolve({
          data: consentRows.filter((r) => r.user_id === f.user_id && r.code === f.code && r.ended_at == null).map((r) => ({ id: r.id })),
          error: null,
        });
      },
      update() { return q; },
    };
    return q;
  },
};

// Getting past the gate means asking for a token. The fake throws a marker so
// the run stops right there, with no vendor call.
const PAST_GATE = "PAST_GATE";
globalThis.__shared = {
  CORS: {},
  VENDORS: { oura: {}, polar: {} },
  admin: () => db,
  freshAccessToken: async (uid, vendor) => { tokenRequests.push({ uid, vendor }); throw new Error(PAST_GATE); },
  json: (body, status = 200) => ({ status, body }),
  ANON_KEY: "anon", SUPABASE_URL: "https://example", SERVICE_KEY: SERVICE,
};

await import(pathToFileURL(built).href);
const handler = globalThis.__handler;
const call = (body, bearer = "user-jwt") => handler({
  method: "POST",
  headers: { get: () => `Bearer ${bearer}` },
  json: async () => body,
});

// ---- checks --------------------------------------------------------------
let passed = 0, failed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name} — ${e.message}`); }
};
const reset = () => { consentRows = []; consentError = null; tokenRequests = []; jwtUser = "u1"; };

await check("nightly job, no C2 → 200 skipped, no token asked", async () => {
  reset();
  const r = await call({ user_id: "u2", vendor: "oura" }, SERVICE);
  assert.equal(r.status, 200);
  assert.equal(r.body.skipped, "no wearable consent (C2)");
  assert.equal(tokenRequests.length, 0);
});

await check("nightly job, active C2 → goes on to fetch", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "u2", code: "C2", ended_at: null }];
  const r = await call({ user_id: "u2", vendor: "polar" }, SERVICE);
  assert.deepEqual(tokenRequests, [{ uid: "u2", vendor: "polar" }]);
  assert.equal(r.status, 500);
  assert.match(String(r.body.error), new RegExp(PAST_GATE));
});

await check("C2 withdrawn → skipped", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "u2", code: "C2", ended_at: "2026-11-29T09:00:00Z" }];
  const r = await call({ user_id: "u2", vendor: "oura" }, SERVICE);
  assert.equal(r.body.skipped, "no wearable consent (C2)");
  assert.equal(tokenRequests.length, 0);
});

await check("only C1 → skipped", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "u2", code: "C1", ended_at: null }];
  assert.equal((await call({ user_id: "u2", vendor: "oura" }, SERVICE)).body.skipped, "no wearable consent (C2)");
});

await check("app's own call: checked for the signed-in user, not a user_id in the body", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "someone-else", code: "C2", ended_at: null }];
  const r = await call({ user_id: "someone-else", vendor: "oura" });
  assert.equal(r.body.skipped, "no wearable consent (C2)");
  assert.equal(tokenRequests.length, 0);
});

await check("app's own call with C2 → goes on to fetch", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "u1", code: "C2", ended_at: null }];
  await call({ vendor: "oura" });
  assert.deepEqual(tokenRequests, [{ uid: "u1", vendor: "oura" }]);
});

await check("consent read fails → error, no token asked", async () => {
  reset();
  consentRows = [{ id: "a", user_id: "u2", code: "C2", ended_at: null }];
  consentError = "timeout";
  const r = await call({ user_id: "u2", vendor: "oura" }, SERVICE);
  assert.equal(r.status, 500);
  assert.match(String(r.body.error), /consent read failed/);
  assert.equal(tokenRequests.length, 0);
});

await check("not signed in → 401, consents not read", async () => {
  reset();
  jwtUser = null;
  const r = await call({ vendor: "oura" });
  assert.equal(r.status, 401);
  assert.equal(tokenRequests.length, 0);
});

fs.rmSync(built, { force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
