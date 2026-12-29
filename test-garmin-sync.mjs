// test-garmin-sync.mjs — the real garmin-sync source against a fake Garmin and a
// fake database.
//
//   npm install --no-save @garmin/fitsdk@21.223.0 fflate@0.8.4
//   node test-garmin-sync.mjs        # must end "ALL PASSED"
//
// The two packages are used by the function only, so they are not in package.json.
import { Encoder, Decoder, Stream, Profile } from "@garmin/fitsdk";
import { zipSync } from "fflate";
import fs from "node:fs";
// Fake database injected in place of supabase-js; "npm:" prefixes removed.
const SRC = "supabase/functions/garmin-sync/";
fs.mkdirSync("t", { recursive: true });
process.on("exit", () => fs.rmSync("t", { recursive: true, force: true }));
fs.copyFileSync(SRC + "map.ts", "t/map.ts");
fs.writeFileSync("t/index.ts", fs.readFileSync(SRC + "index.ts", "utf8")
  .replace(/import \{ createClient \}.*\n/, "const createClient = globalThis.fakeClient;\n")
  .replace(/"npm:(@?[^"@]+(?:\/[^"@]+)?)@[^"]+"/g, '"$1"'));
const m = await import("./t/map.ts");
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? "PASS " : "FAIL ") + n, c ? "" : x ?? ""); };

// ---- synthetic FIT run: 10.5 km, 5:00/km, first half HR 140, second 154, 10 min pause at 5 km
const T0 = new Date("2026-12-28T10:00:00Z");
const enc = new Encoder(); const N = Profile.MesgNum;
const at = (s) => new Date(+T0 + s * 1000);
enc.onMesg(N.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, timeCreated: T0, serialNumber: 1 });
enc.onMesg(N.EVENT, { timestamp: T0, event: "timer", eventType: "start" });
for (let s = 0; s <= 3150; s++) {
  if (s === 1501) { enc.onMesg(N.EVENT, { timestamp: at(1500), event: "timer", eventType: "stopAll" }); enc.onMesg(N.EVENT, { timestamp: at(2100), event: "timer", eventType: "start" }); }
  enc.onMesg(N.RECORD, { timestamp: at(s <= 1500 ? s : s + 600), distance: s * 10 / 3, heartRate: s <= 1575 ? 140 : 154, cadence: 85, power: 250, enhancedAltitude: 10, positionLat: 1, positionLong: 1 });
}
const fit = enc.close();
const dec = new Decoder(Stream.fromByteArray(fit)).read();
const r = m.analyseRun(dec.messages.recordMesgs, dec.messages.eventMesgs);
ok("FIT decodes without errors", dec.errors.length === 0, dec.errors);
ok("11 splits, last one 500 m", r.km_splits.length === 11 && Math.abs(r.km_splits[10].metres - 500) <= 1, JSON.stringify(r.km_splits.at(-1)));
ok("every split 5:00/km, pause excluded", r.km_splits.every((k) => Math.abs(k.pace_s_per_km - 300) <= 1), JSON.stringify(r.km_splits));
ok("cadence doubled, HR, power", r.km_splits[0].cadence === 170 && r.km_splits[0].hr === 140 && r.km_splits[9].hr === 154 && r.km_splits[0].power === 250);
ok("drift = 1-140/154 = 9.1 %", Math.abs(r.hr_drift_pct - 9.1) <= 0.1, r.hr_drift_pct);
// Climb: 8 km with two 40 m hills, plus the jitter a real watch shows.
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const hill = (d) => (d < 1000 ? 0 : d < 2000 ? (d - 1000) * 0.04 : d < 3000 ? 40 - (d - 2000) * 0.04 : d < 5000 ? 0 : d < 6000 ? (d - 5000) * 0.04 : 40);
  const rec = Array.from({ length: 2401 }, (_, i) => ({ timestamp: at(i), distance: i * 10 / 3, heartRate: 140, enhancedAltitude: Math.round((20 + hill(i * 10 / 3) + rnd() * 0.8) * 5) / 5 }));
  const up = (total) => m.analyseRun(rec, [], total).km_splits.map((k) => k.ascent_m);
  let naive = 0; for (let i = 1; i < rec.length; i++) naive += Math.max(0, rec[i].enhancedAltitude - rec[i - 1].enhancedAltitude);
  const u = up(80);
  ok("jitter alone would more than double the climb (the fault of 28 Dec)", naive > 160, naive);
  ok("climb agrees with Garmin's total", Math.abs(u.reduce((a, b) => a + b, 0) - 80) <= 6, JSON.stringify(u));
  ok("and lands on the right kilometres", Math.abs(u[1] - 40) <= 4 && Math.abs(u[5] - 40) <= 4 && [0, 2, 3, 4, 6, 7].every((k) => u[k] <= 3), JSON.stringify(u));
  ok("no total, or one the file cannot match → no climb given", up(null).every((x) => x === null) && up(900).every((x) => x === null));
}
ok("too few points → nulls", m.analyseRun([], []).km_splits === null);

ok("windows cover every day once", JSON.stringify(m.windows("2026-01-01", "2026-03-05", 30)) === '[["2026-01-01","2026-01-30"],["2026-01-31","2026-03-01"],["2026-03-02","2026-03-05"]]');
ok("sport detection", ["running", "treadmill_running", "trail_running", "virtual_run", "track_running"].every(m.isRun) && !["strength_training", "skate_skiing_ws", "trunk", "walking", null].some(m.isRun));

// ---- whole function against fake Garmin and fake database
const act = (id, day, type, extra = {}) => ({ activityId: id, activityName: "Espoo SECRETPLACE", locationName: "SECRETPLACE", startLatitude: 60.123, startLongitude: 24.9, startTimeLocal: day + " 00:30:00", startTimeGMT: m.addDays(day, -1) + " 22:30:00", activityType: { typeKey: type }, duration: 3600, distance: type.includes("run") ? 10500 : 0, averageHR: 141.4, maxHR: 170, activityTrainingLoad: 98.76, hrTimeInZone_1: 60.6, hrTimeInZone_5: 0, avgPower: 250, ...extra });
let tables, garmin, calls, consent, mode;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki" }).format(new Date());
const reset = (o = {}) => { calls = []; consent = true; mode = "ok"; const from = o.from ?? m.addDays(today, -2);
  tables = { garmin_workouts: [], garmin_vo2max: [], garmin_days: [], garmin_zones: [], wearable_workouts: [{ user_id: "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee", vendor: "oura", vendor_session_id: "o1", sport: "running" }], garmin_sync_state: [{ user_id: "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee", sync_from: from, covered_from: o.covered ?? null, last_error: null }] };
  garmin = o.garmin ?? [act(1, today, "running"), act(2, today, "strength_training", { summarizedExerciseSets: [{ category: "BENCH_PRESS", sets: 4, reps: 40, maxWeight: 80000 }] }), act(3, m.addDays(today, -40), "running")]; };
globalThis.fakeClient = () => ({ from(t) {
  let rows = t === "consents" ? (consent ? [{ id: 1, user_id: "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee", code: "C2", ended_at: null }] : []) : tables[t];
  const f = []; let op = "select", arg, opt, lim = Infinity, single = false, ord;
  const q = { select() { return q; }, eq(k, v) { f.push((x) => x[k] === v); return q; }, is(k, v) { f.push((x) => (x[k] ?? null) === v); return q; }, in(k, v) { f.push((x) => v.includes(x[k])); return q; },
    order(k) { ord = k; return q; }, limit(n) { lim = n; return q; }, maybeSingle() { single = true; return q; },
    update(a) { op = "update"; arg = a; return q; }, upsert(a, o) { op = "upsert"; arg = a; opt = o; return q; },
    then(res) { if (op === "upsert") { const ks = opt.onConflict.split(","); for (const a of arg) { const e = rows.find((x) => ks.every((k) => x[k] === a[k])); e ? Object.assign(e, a) : rows.push({ file_status: t === "garmin_workouts" ? "not_needed" : undefined, ...a }); } return res({ error: null }); }
      let hit = rows.filter((x) => f.every((g) => g(x))); if (op === "update") { hit.forEach((x) => Object.assign(x, arg)); return res({ error: null }); }
      if (ord) hit = [...hit].sort((a, b) => a[ord] < b[ord] ? 1 : -1); hit = hit.slice(0, lim); res({ data: single ? hit[0] ?? null : hit, error: null }); } };
  return q; } });
let svc = "sb_secret_REAL"; let handler; globalThis.Deno = { env: { get: (n) => n === "GARMIN_PERSONAL_API_KEY" ? "FAKEKEY" : n === "SUPABASE_SERVICE_ROLE_KEY" ? svc : "x" }, serve: (h) => { handler = h; } };
// The waits before a new try are recorded and skipped; `faults` are served first.
const waits = [], faults = [], realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => { if (ms >= 1000) waits.push(ms); return realTimeout(f, ms >= 1000 ? 0 : ms, ...a); };
globalThis.fetch = async (u, init) => { calls.push([u, init?.method ?? "GET"]); const url = new URL(u);
  if (faults.length) { const f = faults.shift(); if (typeof f === "number") return new Response("", { status: f }); if (f) throw f; }
  if (u.endsWith("/token")) return mode === "badkey" ? new Response("FAKEKEY", { status: 401 }) : new Response("TOK");
  if (u.includes("maxmet")) { const [a, b] = url.pathname.split("/").slice(-2); return Response.json([today, m.addDays(today, -40)].filter((d) => d >= a && d <= b).map((d) => ({ generic: { calendarDate: d, vo2MaxPreciseValue: 41.4 }, cycling: null }))); }
  if (u.includes("search/activities")) { const p = url.searchParams; const l = garmin.filter((x) => x.startTimeLocal.slice(0, 10) >= p.get("startDate") && x.startTimeLocal.slice(0, 10) <= p.get("endDate")); return Response.json(l.slice(+p.get("start"), +p.get("start") + +p.get("limit"))); }
  if (u.includes("download")) { if (mode === "429") return new Response("", { status: 429 }); if (mode === "badzip") return new Response("junk"); return new Response(zipSync({ "1.fit": fit })); }
  if (u.includes("dailysummaries")) { const p = url.searchParams; if (mode === "nodays") return new Response("", { status: 500 }); return Response.json({ data: [[today, 88, 21], [m.addDays(today, -1), 0, 0], [m.addDays(today, -2), null, null]].filter(([d]) => d >= p.get("startDate") && d <= p.get("endDate")).map(([d, hi, lo]) => ({ calendarDate: d, bodyBattery: hi === null ? null : { maxValue: hi, minValue: lo, chargedValue: 60, drainedValue: 55 }, heartRate: { restingValue: 51 } })) }); }
  if (u.includes("heartRateZones")) return Response.json([{ sport: "RUNNING", zone1Floor: 1, zone2Floor: 2, zone3Floor: 3, zone4Floor: 4, zone5Floor: 5 }, { sport: "DEFAULT", trainingMethod: "LACTATE_THRESHOLD", maxHeartRateUsed: 178, lactateThresholdHeartRateUsed: lthr, zone1Floor: 103, zone2Floor: 127, zone3Floor: 140, zone4Floor: 149, zone5Floor: lthr - 2 }]);
  throw new Error("unexpected " + u); };
let lthr = 159;
await import("./t/index.ts");
const run = async (auth = "Bearer sb_secret_REAL") => { const x = await handler(new Request("http://x", { method: "POST", headers: auth ? { Authorization: auth } : {} })); return { s: x.status, b: await x.json() }; };
reset(); ok("forged admin token refused, nothing fetched", (await run("Bearer h.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.s")).s === 403 && !calls.length);
ok("wrong or missing key refused", (await run("Bearer sb_secret_NO")).s === 403 && (await run(null)).s === 403);
svc = undefined; ok("no service key configured → refused", (await run("Bearer undefined")).s === 403 && (await run(null)).s === 403 && !calls.length); svc = "sb_secret_REAL";
let x = await run(); const W = () => tables.garmin_workouts, A = () => tables.wearable_workouts.filter((r) => r.vendor === "garmin");
ok("app rows: same sessions, app sport codes, linked by id", A().length === 2 && A().find((r) => r.vendor_session_id === "1").sport === "running" && A().find((r) => r.vendor_session_id === "2").sport === "strengthTraining" && A().every((r) => r.source === null && r.hr_avg === 141 && r.duration_minutes === 60));
ok("app rows carry only the app's columns", Object.keys(A()[0]).filter((k) => !["user_id", "vendor", "vendor_session_id", "sport", "source", "started_at", "day", "duration_minutes", "distance_km", "hr_avg", "hr_max", "raw", "fetched_at", "file_status"].includes(k)).length === 0);
ok("other vendors' rows untouched", tables.wearable_workouts.filter((r) => r.vendor === "oura").length === 1);
ok("unknown sport is visible, not guessed; none stays null", m.appSport("racket_sports") === "garmin:racket_sports" && m.appSport(null) === null);
ok("first run saves 2 workouts, 1 VO2max, 1 run file", x.s === 200 && x.b.workouts === 2 && x.b.vo2max_days === 1 && x.b.run_files === 1, JSON.stringify(x));
const w = W().find((r) => r.activity_id === 1), s2 = W().find((r) => r.activity_id === 2);
ok("late-evening UTC start keeps Helsinki day", w.day === today);
ok("run has splits; strength has sets, no distance, no file", w.km_splits.length === 11 && w.file_status === "done" && s2.strength_sets[0].category === "BENCH_PRESS" && s2.distance_km === null && s2.file_status === "not_needed");
ok("zones: 61 s and a real 0", w.zone1_seconds === 61 && w.zone5_seconds === 0 && w.zone2_seconds === null);
ok("no location, place or title stored", !/SECRETPLACE|60\.123|position/i.test(JSON.stringify(tables)));
ok("Body Battery saved; a day without a reading is left out", tables.garmin_days.length === 2 && tables.garmin_days.find((d) => d.day === today).battery_high === 88 && !tables.garmin_days.some((d) => d.battery_high === null), JSON.stringify(tables.garmin_days));
ok("the general zones are stored, not one sport's", tables.garmin_zones.length === 1 && tables.garmin_zones[0].z2 === 127 && tables.garmin_zones[0].lthr === 159 && tables.garmin_zones[0].from_day === today);
await run(); ok("unchanged zones add no row", tables.garmin_zones.length === 1);
tables.garmin_zones[0].from_day = m.addDays(today, -30); lthr = 162; await run();
ok("changed zones: a new row from today, the old one kept", tables.garmin_zones.length === 2 && tables.garmin_zones[0].z5 === 157 && tables.garmin_zones[1].z5 === 160 && tables.garmin_zones[1].from_day === today, JSON.stringify(tables.garmin_zones)); lthr = 159;
ok("unreadable zones are refused", m.mapZones([]) === null && m.mapZones(null) === null && m.mapZones([{ zone1Floor: 100, zone2Floor: 90, zone3Floor: 140, zone4Floor: 150, zone5Floor: 160 }]) === null);
calls = []; x = await run();
ok("second run: no duplicates, no repeat download", A().length === 2 && W().length === 2 && !calls.some(([u]) => u.includes("download")) && w.km_splits.length === 11 && w.file_status === "done");
tables.garmin_sync_state[0].sync_from = m.addDays(today, -60); await run();
ok("moving start date back imports history once", W().length === 3 && tables.garmin_vo2max.length === 2 && tables.garmin_sync_state[0].covered_from === m.addDays(today, -60));
calls = []; x = await run(); ok("then back to the last 7 days", x.b.from === m.addDays(today, -7), x.b.from);
reset({ from: m.addDays(today, 1) }); x = await run(); ok("start date tomorrow → waits, no calls", x.b.skipped && !calls.length);
reset(); consent = false; x = await run(); ok("no consent → no calls, nothing written", x.b.skipped && !calls.length && !A().length);
reset(); mode = "badkey"; x = await run(); ok("expired key → clear error, key not leaked", x.s === 500 && tables.garmin_sync_state[0].last_error === "garmin token failed (401)" && !JSON.stringify([x, tables]).includes("FAKEKEY"));
reset(); mode = "429"; x = await run(); ok("rate limit → workouts saved, file retried later", x.s === 200 && W().length === 2 && W()[0].file_status === "pending"); mode = "ok"; await run(); ok("…and done on next run", W()[0].file_status === "done");
reset(); mode = "nodays"; x = await run(); ok("no Body Battery → sessions still saved, fault reported", x.s === 200 && W().length === 2 && A().length === 2 && /^extras: garmin usersummary-service failed \(500\)/.test(tables.garmin_sync_state[0].last_error) && !!tables.garmin_sync_state[0].last_synced_at, tables.garmin_sync_state[0].last_error); mode = "ok";
const tokens = () => calls.filter(([u]) => u.endsWith("/token")).length;
const state = () => tables.garmin_sync_state[0];
reset(); waits.length = 0; faults.push(504); x = await run(); ok("one 504 on the token (29 Dec) → waits 3 s, tries again, all synced", x.s === 200 && tokens() === 2 && waits.join() === "3000" && W().length === 2 && state().last_error === null, JSON.stringify([x, waits]));
reset(); waits.length = 0; faults.push(new DOMException("t", "TimeoutError"), 502); x = await run(); ok("a timeout and a 502 → third try works", x.s === 200 && tokens() === 3 && waits.join() === "3000,8000");
reset(); waits.length = 0; faults.push(504, 504, 504); x = await run(); ok("three faults → gives up, says why", x.s === 500 && tokens() === 3 && state().last_error === "garmin token failed (504)" && !state().last_synced_at);
reset(); waits.length = 0; faults.push(null, 503); x = await run(); ok("a fault after the token is tried again too", x.s === 200 && tokens() === 1 && waits.join() === "3000" && state().last_error === null);
reset(); mode = "badkey"; waits.length = 0; await run(); ok("a refused key is never tried again", tokens() === 1 && !waits.length);
reset(); mode = "429"; await run(); ok("nor is a rate limit", !waits.length && calls.filter(([u]) => u.includes("download")).length === 1); mode = "ok";
{ const now = Date.now; let t = now(); Date.now = () => t; reset(); waits.length = 0; const f = globalThis.fetch;
  globalThis.fetch = async (...a) => { t += 20_000; return f(...a); }; faults.push(504, 504, 504); x = await run(); globalThis.fetch = f; Date.now = now; faults.length = 0;
  ok("slow faults → no new try after the time window", x.s === 500 && tokens() === 2, JSON.stringify([tokens(), waits])); }
reset(); mode = "badzip"; x = await run(); ok("broken file marked failed, rest saved", x.s === 200 && W()[0].file_status === "failed" && W().length === 2);
reset({ garmin: Array.from({ length: 250 }, (_, i) => act(i + 1, today, "walking")) }); x = await run(); ok("250 activities → all pages read", W().length === 250);
ok("only the token call is a POST", calls.every(([u, k]) => (k === "POST") === u.endsWith("/token")));
console.log(bad ? `${bad} FAILED` : "ALL PASSED");
process.exitCode = bad ? 1 : 0;
