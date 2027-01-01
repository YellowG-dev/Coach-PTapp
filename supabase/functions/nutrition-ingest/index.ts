// nutrition-ingest — receives John's MyFitnessPal meals from his phone.
// MyFitnessPal -> Health Connect -> HC Webhook (Android app) -> here -> nutrition_records.
//
// Deploy with verify_jwt = false: the phone app cannot sign in to Supabase. This
// function checks its own key instead, in the header x-nutrition-key.
//
// Secret: NUTRITION_WEBHOOK_KEY, at least 24 characters, the same value as in the
// phone app. The key writes one person's meals, so the person is fixed here and
// never taken from the message.
//
// It never touches day_logs: that table is last write wins per day, and a day
// waiting on a device would overwrite what is written here. The app reads
// nutrition_records and fills its own fields.

import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import { mapPayload } from "./map.ts";

const OWNER_USER_ID = "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee";
const MIN_KEY = 24;
const MAX_BYTES = 5_000_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Compares digests, so the time taken says nothing about the key. */
async function sameKey(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const key = Deno.env.get("NUTRITION_WEBHOOK_KEY")?.trim() ?? "";
  if (key.length < MIN_KEY) return json({ error: "server key missing or too short" }, 503);
  if (!(await sameKey((req.headers.get("x-nutrition-key") ?? "").trim(), key))) {
    return json({ error: "wrong key" }, 401);
  }

  const text = await req.text();
  if (text.length > MAX_BYTES) return json({ error: "message too large" }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error();
  } catch {
    return json({ error: "not readable JSON" }, 400);
  }
  // The app's Test button sends two invented meals, marked like this.
  if (body.test) return json({ ok: true, test: "key accepted, nothing stored" });

  const { rows, deleted, unreadable, otherApps } = mapPayload(body);
  const note = {
    ...(unreadable ? { unreadable } : {}),
    ...(otherApps.length ? { ignored_sources: otherApps } : {}),
  };
  if (!rows.length && !deleted.length) return json({ ok: true, saved: 0, deleted: 0, ...note });

  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    // Same rule as wearable-sync and garmin-sync: no wearable consent, nothing stored.
    const consent = await db.from("consents").select("id")
      .eq("user_id", OWNER_USER_ID).eq("code", "C2").is("ended_at", null).limit(1);
    if (consent.error) throw new Error(`consent read: ${consent.error.message}`);
    if (!consent.data?.length) return json({ ok: true, skipped: "no wearable consent (C2)" });

    // One database call, so a message is stored whole or not at all.
    const saved = await db.rpc("save_nutrition_records", {
      p_user: OWNER_USER_ID, p_records: rows, p_deleted: deleted,
    });
    if (saved.error) throw new Error(`save: ${saved.error.message}`);
    return json({ ok: true, ...saved.data, days: [...new Set(rows.map((r) => r.day))].sort(), ...note });
  } catch (e) {
    console.error("nutrition-ingest", String((e as Error).message ?? e).slice(0, 300));
    return json({ error: "could not store, try again" }, 500); // the phone app keeps it and resends
  }
});
