// garmin-sync — copies John's Garmin workouts, VO2max and run details into the
// garmin_* tables, using Garmin's Personal API. Read-only towards Garmin.
// Each session is also written to wearable_workouts as vendor "garmin", which is
// what the app reads; the detail (zones, load, splits) stays in garmin_workouts.
//
// Called by wearable-cron with the service role key, twice a day.
// Deploy with verify_jwt = true, like wearable-sync.
//
// Secret: GARMIN_PERSONAL_API_KEY. The key opens one person's data, so the
// person is fixed here and never taken from the request.
// Expires at most a year after it was created; the sync then reports
// "garmin token failed (401)" in garmin_sync_state.last_error.

import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import { Decoder, Stream } from "npm:@garmin/fitsdk@21.223.0";
import { unzipSync } from "npm:fflate@0.8.4";
import { addDays, analyseRun, isRun, mapActivity, mapDays, mapVo2max, mapZones, num, toWearable, windows } from "./map.ts";

const OWNER_USER_ID = "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee";
const BASE = "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const RECHECK_DAYS = 7;   // re-read the last week, so late uploads and edits arrive
const WINDOW_DAYS = 30;   // the widest VO2max range tested against the real API
const PAGE = 100;
const MAX_FILES = 15;     // run files per call; the rest wait for the next call
const PAUSE_MS = 200;
const TIMEOUT_MS = 20_000;
const RETRY_MS = [3_000, 8_000];  // wait before the second and the third try
const RETRY_WINDOW_MS = 40_000;   // no new try later than this: the cron job waits 60 s

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Same check as wearable-sync. The service key is a new-style secret key, not a
// JWT, so it carries no role claim to read (first live run, 28 Dec 2026: 403).
function isServiceCall(req: Request): boolean {
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  return !!service && bearer === service;
}

/**
 * One request to Garmin, tried again when Garmin itself did not manage to answer
 * (5xx, timeout, dropped connection). On 29 Dec 2026 a single 504 on the token
 * lost the whole morning run. A refusal (4xx: key, rate limit) is an answer and is
 * never repeated. Every request here only reads, so repeating it is safe.
 */
let retryUntil = 0;
async function ask(url: string, init: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    let res: Response | null = null, fault: unknown = null;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status < 500) return res;
    } catch (e) {
      fault = e;
    }
    if (i >= RETRY_MS.length || Date.now() + RETRY_MS[i] > retryUntil) {
      if (res) return res;
      throw fault;
    }
    await res?.body?.cancel();
    await sleep(RETRY_MS[i]);
  }
}

async function garminToken(): Promise<string> {
  const key = Deno.env.get("GARMIN_PERSONAL_API_KEY")?.trim();
  if (!key) throw new Error("missing GARMIN_PERSONAL_API_KEY");
  const res = await ask(BASE + TOKEN_PATH, {
    method: "POST",
    headers: { Accept: "*/*", Authorization: `ApiKey ${key}` },
  });
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(`garmin token failed (${res.status})`);
  return text;
}

async function garminGet(token: string, path: string, accept = "application/json"): Promise<Response> {
  await sleep(PAUSE_MS);
  const res = await ask(BASE + path, {
    headers: { Accept: accept, Authorization: `Bearer ${token}` },
  });
  // Path without its query: enough to find the fault, nothing personal in it.
  if (!res.ok) throw new Error(`garmin ${path.split("?")[0].split("/")[1]} failed (${res.status})`);
  return res;
}

async function garminJson(token: string, path: string): Promise<unknown> {
  const text = await (await garminGet(token, path)).text();
  return text ? JSON.parse(text) : null;
}

async function readRunFile(token: string, activityId: number, totalAscent: number | null) {
  const res = await garminGet(token, `/download-service/files/activity/${activityId}`,
    "application/zip, application/x-zip-compressed, application/octet-stream");
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const name = Object.keys(files).find((n) => n.toLowerCase().endsWith(".fit"));
  if (!name) throw new Error("no .fit file in download");
  const { messages } = new Decoder(Stream.fromByteArray(files[name])).read();
  return analyseRun(messages.recordMesgs ?? [], messages.eventMesgs ?? [], totalAscent);
}

Deno.serve(async (req) => {
  if (!isServiceCall(req)) return json({ error: "not allowed" }, 403);
  retryUntil = Date.now() + RETRY_WINDOW_MS;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const check = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`${label}: ${error.message}`);
  };

  try {
    // Same rule as wearable-sync: no wearable consent, no fetch.
    const consent = await db.from("consents").select("id")
      .eq("user_id", OWNER_USER_ID).eq("code", "C2").is("ended_at", null).limit(1);
    check("consent read", consent.error);
    if (!consent.data?.length) return json({ ok: true, skipped: "no wearable consent (C2)" });

    const st = await db.from("garmin_sync_state").select("sync_from, covered_from")
      .eq("user_id", OWNER_USER_ID).maybeSingle();
    check("state read", st.error);
    if (!st.data) return json({ ok: true, skipped: "no garmin_sync_state row" });

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki" }).format(new Date());
    const syncFrom = st.data.sync_from as string;
    const covered = st.data.covered_from as string | null;
    if (syncFrom > today) return json({ ok: true, skipped: `starts ${syncFrom}` });
    // First run, or sync_from moved earlier: read everything from sync_from.
    const recent = addDays(today, -RECHECK_DAYS);
    const from = covered === null || syncFrom < covered || recent < syncFrom ? syncFrom : recent;

    const token = await garminToken();
    let workouts = 0, vo2 = 0;

    for (const [a, b] of windows(from, today, WINDOW_DAYS)) {
      const v = mapVo2max(OWNER_USER_ID, await garminJson(token, `/metrics-service/metrics/maxmet/daily/${a}/${b}`))
        .filter((r) => r.day >= syncFrom);
      if (v.length) check("vo2max save", (await db.from("garmin_vo2max").upsert(v, { onConflict: "user_id,day" })).error);
      vo2 += v.length;

      for (let start = 0; ; start += PAGE) {
        const page = await garminJson(token,
          `/activitylist-service/activities/search/activities?start=${start}&limit=${PAGE}&startDate=${a}&endDate=${b}`);
        const list = Array.isArray(page) ? page : [];
        const rows = list.map((x) => mapActivity(OWNER_USER_ID, x)).filter((r) => r !== null)
          .filter((r) => r.day >= syncFrom);
        if (rows.length) {
          // file_status is left out, so a re-read never resets a finished run.
          check("workout save", (await db.from("garmin_workouts").upsert(rows, { onConflict: "user_id,activity_id" })).error);
          check("app session save", (await db.from("wearable_workouts")
            .upsert(rows.map(toWearable), { onConflict: "user_id,vendor,vendor_session_id" })).error);
          const runs = rows.filter((r) => isRun(r.sport)).map((r) => r.activity_id);
          if (runs.length) {
            check("run queue", (await db.from("garmin_workouts").update({ file_status: "pending" })
              .eq("user_id", OWNER_USER_ID).eq("file_status", "not_needed").in("activity_id", runs)).error);
          }
        }
        workouts += rows.length;
        if (list.length < PAGE) break;
      }
    }

    // Run files, newest first. One bad file is marked and never blocks the rest;
    // a refused or failed download stays pending and is tried again next time.
    const queue = await db.from("garmin_workouts").select("activity_id, running")
      .eq("user_id", OWNER_USER_ID).eq("file_status", "pending")
      .order("started_at", { ascending: false }).limit(MAX_FILES);
    check("queue read", queue.error);
    let files = 0, fileError: string | null = null;
    for (const { activity_id, running } of queue.data ?? []) {
      let patch: Record<string, unknown>;
      try {
        patch = { ...(await readRunFile(token, activity_id as number, num(running?.elevationGain))), file_status: "done" };
        files++;
      } catch (e) {
        fileError = String((e as Error).message).slice(0, 200);
        if (/failed \((429|5\d\d|401|403)\)/.test(fileError) || (e as Error).name === "TimeoutError") break;
        patch = { file_status: "failed" };
      }
      check("run save", (await db.from("garmin_workouts").update(patch)
        .eq("user_id", OWNER_USER_ID).eq("activity_id", activity_id)).error);
    }

    // Body Battery and the heart rate zones. Sessions matter more: a fault here is
    // reported ("extras: ...") but never undoes or stops what is saved above.
    let extrasError: string | null = null;
    try {
      for (const [a, b] of windows(from, today, WINDOW_DAYS)) {
        const d = mapDays(OWNER_USER_ID, await garminJson(token, `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`))
          .filter((r) => r.day >= syncFrom);
        if (d.length) check("day save", (await db.from("garmin_days").upsert(d, { onConflict: "user_id,day" })).error);
      }
      const zones = mapZones(await garminJson(token, "/biometric-service/heartRateZones/v2"));
      if (!zones) throw new Error("zones not readable");
      const last = await db.from("garmin_zones").select("z1, z2, z3, z4, z5, max_hr, lthr, method")
        .eq("user_id", OWNER_USER_ID).order("from_day", { ascending: false }).limit(1);
      check("zones read", last.error);
      const old = last.data?.[0] as Record<string, unknown> | undefined;
      // A new row only when something changed, so the table is the zones' history.
      if (!old || Object.entries(zones).some(([k, v]) => old[k] !== v)) {
        check("zones save", (await db.from("garmin_zones").upsert(
          [{ user_id: OWNER_USER_ID, from_day: today, ...zones, fetched_at: new Date().toISOString() }],
          { onConflict: "user_id,from_day" })).error);
      }
    } catch (e) {
      extrasError = `extras: ${String((e as Error).message)}`.slice(0, 200);
    }

    check("state save", (await db.from("garmin_sync_state").update({
      covered_from: syncFrom, last_synced_at: new Date().toISOString(),
      last_error: fileError ? `run file: ${fileError}` : extrasError,
    }).eq("user_id", OWNER_USER_ID)).error);
    return json({ ok: true, from, workouts, vo2max_days: vo2, run_files: files, file_error: fileError, extras_error: extrasError });
  } catch (e) {
    const message = String((e as Error).message ?? e).slice(0, 300);
    await db.from("garmin_sync_state").update({ last_error: message }).eq("user_id", OWNER_USER_ID);
    return json({ error: message }, 500);
  }
});
