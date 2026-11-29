// wearable-connect — called by the client app with the user's JWT.
// Returns the vendor authorize URL carrying a signed, short-lived state.
// Nothing is written here; the vendor's own consent has not happened yet.
//
// v3 (Step 10 Phase 3, 29 Nov 2026): refuses (403) unless the person has an
// active wearable consent C2 in public.consents. The client app asks for C2
// before calling this; the check here makes it hold for any caller. A failed
// consent read refuses too (500): no link is handed out on an unknown answer.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { CORS, VENDORS, Vendor, REDIRECT_URI, ANON_KEY, SUPABASE_URL, admin, creds, signState, json } from "./shared.ts";

/** True when the user has an active (not ended) C2 row. Throws on a failed read. */
export async function hasActiveC2(userId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("consents")
    .select("id")
    .eq("user_id", userId)
    .eq("code", "C2")
    .is("ended_at", null)
    .limit(1);
  if (error) throw new Error(`consent read failed: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const client = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return json({ error: "not signed in" }, 401);

    const { vendor } = await req.json().catch(() => ({ vendor: null })) as { vendor: Vendor | null };
    if (!vendor || !(vendor in VENDORS)) return json({ error: "vendor must be 'oura' or 'polar'" }, 400);

    if (!(await hasActiveC2(user.id))) {
      return json({ error: "wearable consent (C2) not given" }, 403);
    }

    const v = VENDORS[vendor];
    const state = await signState({
      sub: user.id,
      v: vendor,
      exp: Math.floor(Date.now() / 1000) + 600,
      n: crypto.randomUUID(),
    });

    const url = new URL(v.authorizeUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", creds(vendor).id);
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("scope", v.scopes);
    url.searchParams.set("state", state);

    return json({ url: url.toString() });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
