// test-client-invite.mjs — runs the REAL client-invite source (types stripped
// by esbuild) against a fake auth and a fake database. Step 10 Phase 4.
//
//   node test-client-invite.mjs        # must end "0 failed"
//
// It cannot see table permissions (a fake database has none), so the function
// also needs one live run after it is deployed.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";

const src = fs.readFileSync(process.argv[2] || "supabase/functions/client-invite/index.ts", "utf8");
const js = transformSync(src, { loader: "ts", format: "esm" }).code
  .replace(/^import \{ createClient \}.*supabase-js.*$/m, "const createClient = (...a) => globalThis.__createClient(...a);")
  .replaceAll("Deno.env.get(", "globalThis.__env(")
  .replace("Deno.serve(", "globalThis.__handler = (");
assert.ok(!/^import /m.test(js), "an import was left unstubbed");
assert.ok(!js.includes("Deno."), "a Deno call was left unstubbed");
const built = path.join(os.tmpdir(), `client-invite-built-${process.pid}.mjs`);
fs.writeFileSync(built, js);

let s;
const reset = (over = {}) => {
  s = { user: { id: "coach" }, links: [{ client_id: "old" }], linksError: null, createError: null, rpcError: null, deleteError: null, log: [], ...over };
};
globalThis.__env = (k) => k;
globalThis.__createClient = (_url, key) => key === "SUPABASE_ANON_KEY"
  ? {
      auth: { getUser: async () => ({ data: { user: s.user }, error: s.user ? null : { message: "no" } }) },
      from: (table) => ({ select: () => ({ eq: (col, val) => ({ limit: async () => {
        s.log.push(["links", table, col, val]);
        return s.linksError ? { data: null, error: { message: s.linksError } } : { data: s.links, error: null };
      } }) }) }),
    }
  : {
      auth: { admin: {
        createUser: async (a) => { s.log.push(["create", key, a]); return s.createError ? { data: { user: null }, error: s.createError } : { data: { user: { id: "new" } }, error: null }; },
        deleteUser: async (id) => { s.log.push(["delete", id]); return { error: s.deleteError }; },
      } },
      rpc: async (fn, a) => { s.log.push(["rpc", fn, a]); return { error: s.rpcError }; },
    };

await import(pathToFileURL(built).href);
const call = async (body = { email: "New@Example.com ", name: " Aino " }, method = "POST") => {
  const r = await globalThis.__handler({ method, headers: { get: () => "Bearer jwt" }, json: async () => { if (body === "bad") throw new Error("x"); return body; } });
  const text = await r.text();
  return { status: r.status, body: text.startsWith("{") ? JSON.parse(text) : text };
};
const did = (what) => s.log.filter((l) => l[0] === what);

let passed = 0, failed = 0;
const check = async (name, fn) => {
  try { reset(); await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name} — ${e.message}`); }
};

await check("a coach invites: account, link, intake address", async () => {
  const r = await call();
  assert.equal(r.status, 200);
  assert.equal(r.body.client_id, "new");
  assert.equal(r.body.intake_url, "https://coach.yellowg.fi/intake.html");
  assert.deepEqual(did("create")[0], ["create", "SUPABASE_SERVICE_ROLE_KEY", { email: "new@example.com", email_confirm: true }]);
  assert.deepEqual(did("rpc")[0], ["rpc", "create_client", { p_coach: "coach", p_client: "new", p_name: "Aino" }]);
  assert.equal(did("delete").length, 0);
});
await check("the coach id comes from the session, never from the request", async () => {
  await call({ email: "a@b.fi", name: "A", coach_id: "evil", p_coach: "evil" });
  assert.equal(did("rpc")[0][2].p_coach, "coach");
  assert.deepEqual(did("links")[0], ["links", "coach_links", "coach_id", "coach"]);
});
await check("not signed in → 401, nothing created", async () => {
  s.user = null; assert.equal((await call()).status, 401); assert.equal(did("create").length, 0);
});
await check("a client account → 403, nothing created", async () => {
  s.links = []; assert.equal((await call()).status, 403); assert.equal(did("create").length, 0);
});
await check("coach check fails → 500, nothing created", async () => {
  s.linksError = "timeout"; assert.equal((await call()).status, 500); assert.equal(did("create").length, 0);
});
for (const [label, body] of [["bad email", { email: "nope", name: "A" }], ["no name", { email: "a@b.fi", name: " " }], ["name too long", { email: "a@b.fi", name: "x".repeat(61) }], ["unreadable body", "bad"]]) {
  await check(`${label} → 400, nothing created`, async () => { assert.equal((await call(body)).status, 400); assert.equal(did("create").length, 0); });
}
await check("address already has an account → 409, nobody linked or deleted", async () => {
  s.createError = { code: "email_exists", message: "exists" };
  assert.equal((await call()).status, 409); assert.equal(did("rpc").length, 0); assert.equal(did("delete").length, 0);
});
await check("link step fails → the new account is removed", async () => {
  s.rpcError = { message: "boom" };
  const r = await call(); assert.equal(r.status, 500); assert.deepEqual(did("delete"), [["delete", "new"]]); assert.match(r.body.error, /Nothing was left behind/);
});
await check("link and removal both fail → says it needs fixing by hand", async () => {
  s.rpcError = { message: "boom" }; s.deleteError = { message: "down" };
  assert.match((await call()).body.error, /by hand/);
});
await check("GET → 405; OPTIONS answers the browser check", async () => {
  assert.equal((await call({}, "GET")).status, 405); assert.equal((await call({}, "OPTIONS")).status, 200); assert.equal(s.log.length, 0);
});

fs.rmSync(built, { force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
