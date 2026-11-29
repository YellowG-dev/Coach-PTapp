// test-wearable-connect.mjs — runs the REAL wearable-connect source (types
// stripped by esbuild) against a fake auth, a fake database and fake shared
// helpers. Checks the C2 gate added in v3 (Step 10 Phase 3, 29 Nov 2026).
//
//   node test-wearable-connect.mjs        # must end "0 failed"
//   node test-wearable-connect.mjs <path> # run against another copy (e.g. v2)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";

const src = fs.readFileSync(process.argv[2] || "supabase/functions/wearable-connect/index.ts", "utf8");
let js = transformSync(src, { loader: "ts", format: "esm" }).code;
js = js
  .replace(/^import \{ createClient \}.*supabase-js.*$/m, "const createClient = (...a) => globalThis.__createClient(...a);")
  .replace(/^import \{[^}]*\} from "\.\/shared\.ts";$/m,
    "const { CORS, VENDORS, REDIRECT_URI, ANON_KEY, SUPABASE_URL, admin, creds, signState, json } = globalThis.__shared;")
  .replace("Deno.serve(", "globalThis.__handler = (");
assert.ok(!/^import /m.test(js), "an import was left unstubbed");
const built = path.join(os.tmpdir(), `wearable-connect-built-${process.pid}.mjs`);
fs.writeFileSync(built, js);

// ---- fakes ---------------------------------------------------------------
let signedIn = "u1";                  // user id returned by auth, or null
let consentRows = [];                 // rows of public.consents
let consentError = null;              // simulate a failed read
const queries = [];

globalThis.__createClient = () => ({
  auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null }, error: signedIn ? null : { message: "no" } }) },
});

const db = {
  from(name) {
    const filters = {};
    const q = {
      select() { return q; },
      eq(col, val) { filters[col] = val; return q; },
      is(col, val) { filters[col] = val; return q; },
      limit() {
        queries.push({ table: name, ...filters });
        if (consentError) return Promise.resolve({ data: null, error: { message: consentError } });
        const data = consentRows.filter((r) =>
          r.user_id === filters.user_id && r.code === filters.code && (filters.ended_at === null ? r.ended_at == null : true));
        return Promise.resolve({ data: data.map((r) => ({ id: r.id })), error: null });
      },
    };
    return q;
  },
};

globalThis.__shared = {
  CORS: {},
  VENDORS: { oura: { authorizeUrl: "https://oura.example/authorize", scopes: "daily" }, polar: { authorizeUrl: "https://polar.example/authorize", scopes: "x" } },
  REDIRECT_URI: "https://example/cb",
  ANON_KEY: "anon",
  SUPABASE_URL: "https://example",
  admin: () => db,
  creds: () => ({ id: "cid", secret: "s" }),
  signState: async () => "signed.state",
  json: (body, status = 200) => ({ status, body }),
};

await import(pathToFileURL(built).href);
const handler = globalThis.__handler;
const call = (vendor = "oura") => handler({
  method: "POST",
  headers: { get: () => "Bearer jwt" },
  json: async () => ({ vendor }),
});

// ---- checks --------------------------------------------------------------
let passed = 0, failed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name} — ${e.message}`); }
};

await check("no consent rows → 403, no link", async () => {
  signedIn = "u1"; consentRows = []; consentError = null;
  const r = await call();
  assert.equal(r.status, 403);
  assert.ok(!r.body.url);
});

await check("active C2 → 200 with the vendor link", async () => {
  consentRows = [{ id: "c2", user_id: "u1", code: "C2", ended_at: null }];
  const r = await call("polar");
  assert.equal(r.status, 200);
  assert.match(r.body.url, /^https:\/\/polar\.example\/authorize\?/);
});

await check("only C1 active → 403", async () => {
  consentRows = [{ id: "c1", user_id: "u1", code: "C1", ended_at: null }];
  assert.equal((await call()).status, 403);
});

await check("C2 withdrawn (ended) → 403", async () => {
  consentRows = [{ id: "c2", user_id: "u1", code: "C2", ended_at: "2026-11-29T10:00:00Z" }];
  assert.equal((await call()).status, 403);
});

await check("another user's active C2 does not count → 403", async () => {
  consentRows = [{ id: "c2", user_id: "someone-else", code: "C2", ended_at: null }];
  assert.equal((await call()).status, 403);
});

await check("consent read fails → refused (500), no link", async () => {
  consentRows = [{ id: "c2", user_id: "u1", code: "C2", ended_at: null }];
  consentError = "timeout";
  const r = await call();
  assert.equal(r.status, 500);
  assert.ok(!r.body.url);
  consentError = null;
});

await check("the query asks for this user, code C2, not ended", async () => {
  queries.length = 0;
  await call();
  assert.deepEqual(queries.at(-1), { table: "consents", user_id: "u1", code: "C2", ended_at: null });
});

await check("not signed in → 401, consents not read", async () => {
  signedIn = null; queries.length = 0;
  const r = await call();
  assert.equal(r.status, 401);
  assert.equal(queries.length, 0);
  signedIn = "u1";
});

await check("bad vendor → 400, consents not read", async () => {
  queries.length = 0;
  const r = await call("garmin");
  assert.equal(r.status, 400);
  assert.equal(queries.length, 0);
});

fs.rmSync(built, { force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
