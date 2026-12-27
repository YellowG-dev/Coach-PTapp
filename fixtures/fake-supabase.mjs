// A fake Supabase server for the Phase 4a browser gates, answering inside
// Playwright's request routing. The pages run the REAL supabase-js against it,
// so storage keys, request bodies and error shapes are the real ones. It knows
// nothing about row security: table permissions can only be checked live.
//
// All people and answers are made up. Never paste a real one: public repo.

import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { execSync } from "child_process";
import * as esbuild from "esbuild";

const require = createRequire(import.meta.url);
export const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const ORIGIN = "https://coach.yellowg.fi";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

export function makeSession(id, email) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, email, exp, role: "authenticated" })}.c2ln`;
  return { access_token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id, email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" } };
}

/** The page's script, built fresh from source so a stale bundle cannot pass. */
export async function bundle(entry) {
  const r = await esbuild.build({ entryPoints: [entry], bundle: true, write: false, loader: { ".jsx": "jsx" }, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" });
  return r.outputFiles[0].text;
}

/**
 * Opens a page. `s` is the server: { tables: { name: rows }, fail: Set of table
 * or rpc names, rpc: { name: (args) => data }, auth: { otp, verify }, fn }.
 * Every API request is recorded in s.calls as { name, query, body }.
 */
export async function openPage(browser, { page: html, script, scriptName, server: s, storage = {}, ...context }) {
  const ctx = await browser.newContext(context);
  s.calls = [];
  const errors = [];
  const logged = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await ctx.route(/.*/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status, body) => route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin === ORIGIN) {
      const file = url.pathname.slice(1) || "index.html";
      if (file === "blank") return route.fulfill({ contentType: "text/html", body: "" });
      if (file === scriptName) return route.fulfill({ contentType: "text/javascript", body: script });
      if ([html, "styles.css"].includes(file)) return route.fulfill({ contentType: file.endsWith("css") ? "text/css" : "text/html", body: fs.readFileSync(file) });
      return route.fulfill({ status: 404, body: "" });
    }
    if (!url.hostname.endsWith(".supabase.co")) return route.abort();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const name = url.pathname.split("/").pop();
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    s.calls.push({ name, query: url.search, body });
    if (s.delay) await new Promise((r) => setTimeout(r, s.delay));
    if (url.pathname.startsWith("/auth/v1/")) {
      const r = (s.auth && s.auth[name] && s.auth[name](body)) || [name === "logout" ? 204 : 200, {}];
      return r[0] === 204 ? route.fulfill({ status: 204, headers: cors }) : json(...r);
    }
    if (url.pathname.startsWith("/functions/v1/")) return json(...s.fn(body));
    if (s.fail && s.fail.has(name)) return json(400, { message: `${name} failed`, code: "XX000" });
    if (url.pathname.includes("/rpc/")) return json(200, (s.rpc && s.rpc[name] && s.rpc[name](body)) ?? null);
    let rows = (s.tables || {})[name] || [];
    for (const [k, v] of url.searchParams) if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    return json(200, rows);
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { logged.push(m.text()); if (m.type() === "error" && !/Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`${ORIGIN}/blank`);
  await page.evaluate((o) => Object.entries(o).forEach(([k, v]) => localStorage.setItem(k, v)), storage);
  await page.goto(`${ORIGIN}/${html}`);
  const store = () => page.evaluate(() => ({ ...localStorage }));
  return { page, ctx, errors, logged, store };
}

export function checker() {
  const n = { passed: 0, failed: 0 };
  const check = async (name, fn) => {
    try { await fn(); n.passed++; console.log(`  ok   ${name}`); }
    catch (e) { n.failed++; console.log(`  FAIL ${name}\n       ${String(e.message).split("\n").slice(0, 3).join(" | ")}`); }
  };
  const finish = () => { console.log(`\n${n.passed} passed, ${n.failed} failed`); process.exit(n.failed ? 1 : 0); };
  return { check, finish };
}
