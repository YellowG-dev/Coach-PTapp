// client-invite — called by Coach with the coach's JWT. Creates a new client:
// the sign-in account, the profile, the coach link and an open intake.
//
// Step 10 Phase 4 (27 Dec 2026). Sends NO email: it answers with the intake
// page address, and the coach sends that to the client himself. The client then
// signs in there with an emailed code, which is what proves the address.
//
// Who may call it: only someone who already coaches a client. A client account
// calling this gets 403, so nobody can make themselves a coach. The database
// function create_client checks the same thing again.
//
// All or nothing: if the profile/link/intake step fails, the account made a
// moment earlier is removed, so the same address can be invited again.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const INTAKE_URL = "https://coach.yellowg.fi/intake.html";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    // As the caller: who is this, and do they coach anyone? Row security lets
    // them see only their own links, so this cannot read someone else's.
    const caller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
      auth: { persistSession: false },
    });
    const { data: { user }, error: userError } = await caller.auth.getUser();
    if (userError || !user) return json({ error: "Not signed in." }, 401);

    const links = await caller.from("coach_links").select("client_id").eq("coach_id", user.id).limit(1);
    if (links.error) return json({ error: "Could not check your account. Nothing was created." }, 500);
    if (!links.data || links.data.length === 0) return json({ error: "Only a coach can invite a client." }, 403);

    const body = await req.json().catch(() => null) as { email?: unknown; name?: unknown } | null;
    const email = String(body?.email ?? "").trim().toLowerCase();
    const name = String(body?.name ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json({ error: "That does not look like an email address." }, 400);
    }
    if (name.length < 1 || name.length > 60) {
      return json({ error: "Give the client's first name (1-60 characters)." }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

    // email_confirm: the address counts as confirmed so that the sign-in code
    // works; without a code sent to it, nobody can use the account.
    const made = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (made.error || !made.data?.user) {
      const code = (made.error as { code?: string } | null)?.code;
      if (code === "email_exists" || /already.*registered/i.test(made.error?.message ?? "")) {
        return json({ error: "That email already has an account. Nothing was changed." }, 409);
      }
      return json({ error: `Could not create the account: ${made.error?.message ?? "no user returned"}` }, 500);
    }
    const clientId = made.data.user.id;

    const linked = await admin.rpc("create_client", { p_coach: user.id, p_client: clientId, p_name: name });
    if (linked.error) {
      const undo = await admin.auth.admin.deleteUser(clientId);
      return json({
        error: undo.error
          ? `The account was created but not linked to you, and could not be removed (${linked.error.message}). It needs fixing by hand.`
          : `Could not link the client (${linked.error.message}). Nothing was left behind; try again.`,
      }, 500);
    }

    return json({ ok: true, client_id: clientId, name, email, intake_url: INTAKE_URL });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
