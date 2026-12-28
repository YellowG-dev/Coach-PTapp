// Reading everyone's training data — roster, logs, overrides.
//
// THE ONE RULE IN THIS FILE: no query here filters by user_id.
//
// The coach's own rows arrive through the `owner` branch of the RLS policy
// (user_id = auth.uid()); a client's arrive through the `coach` branch
// (is_coach_of(user_id)). Those are two different code paths *in the
// database*, but they must be one code path *here*. If we fetched "my data"
// and "their data" separately, the coach path would be exercised only against
// Henna's single row and Joonatan's three — and a dashboard that looks
// polished on fifty rows of your own data can quietly fail for an actual
// client. So: one query per table, no filters, and RLS decides what comes
// back. Whatever renders for you renders for them, through the same code.

import { getClient } from "./supabase.js";
import { dateKey } from "./dates.js";

/**
 * Everything the dashboard needs, in one round trip.
 * Resolves to { ok, error, me, roster, logs, overrides, programs, wearables,
 * consents, intakes }. Never throws. `opts.client` exists for the tests.
 */
export async function loadAll(me, opts = {}) {
  const c = opts.client || getClient();
  if (!c || !me) return { ok: false, error: "Not signed in.", roster: [], logs: {}, overrides: {}, programs: [] };

  // Wearable history is windowed rather than unbounded: a year of nights is
  // more than any dashboard view uses, and the rows are wider than day_logs.
  const since = new Date();
  since.setDate(since.getDate() - 120);
  const sinceKey = since.toISOString().slice(0, 10);

  try {
    const [links, profiles, logs, overrides, programs, connections, wDays, wWorkouts, consents, intakes, garminVo2] = await Promise.all([
      // ended_at is the coaching end date (Step 10 Phase 3): the 6-month
      // deletion clock starts from it.
      c.from("coach_links").select("coach_id, client_id, sharing_enabled, ended_at"),
      c.from("profiles").select("id, display_name"),
      c.from("day_logs").select("user_id, day, payload, updated_at").order("day", { ascending: false }),
      c.from("day_overrides").select("user_id, day, payload").order("day", { ascending: false }),
      // Fifth query, same rule: unfiltered, RLS decides. programs_select is
      // (owner_id = auth.uid() OR assigned_to = auth.uid()), so the coach gets
      // the ones he owns and a client would get only their own assigned row.
      // `effective_from` is a date that may be the string "-infinity" — it is
      // passed through untouched and interpreted in adherence.js.
      c.from("programs").select("id, name, owner_id, assigned_to, effective_from, definition"),

      // Wearables, same rule as everything above: no user_id filter, RLS
      // decides. The coach sees a client's rows through is_coach_of() and his
      // own through the owner branch — one code path for both. `raw` is
      // deliberately not selected; it holds the full vendor payload and is for
      // later mapping work, not for rendering.
      c.from("wearable_connections").select("user_id, vendor, status, connected_at, last_synced_at, last_error"),
      c
        .from("wearable_days")
        .select("user_id, vendor, day, sleep_minutes, readiness, resting_hr, hrv, steps")
        .gte("day", sinceKey)
        .order("day", { ascending: false }),
      c
        .from("wearable_workouts")
        .select("user_id, vendor, day, sport, source, started_at, duration_minutes, distance_km, hr_avg, hr_max")
        .gte("day", sinceKey)
        .order("started_at", { ascending: false }),

      // Consents (Step 10 Phase 3), same rule: unfiltered, RLS decides.
      // consents_select is (own rows OR a client linked to you in coach_links)
      // with NO sharing condition, so a withdrawal stays visible after the
      // withdrawal itself has switched sharing off.
      c.from("consents").select("user_id, code, text_version, language, given_at, ended_at, end_reason"),

      // Client intakes (Step 10 Phase 4a), same rule: unfiltered, RLS decides.
      // `answers` is health data: it is shown, and never stored or logged here.
      c.from("intakes").select("client_id, opened_at, submitted_at, closed_at, close_reason, questions_version, language, answers"),

      // Garmin's VO2max (28 Dec 2026). Own rows only: this RLS has no coach
      // branch, because Garmin's personal key opens one person's data.
      c.from("garmin_vo2max").select("user_id, day, value").order("day"),
    ]);

    const firstError = links.error || profiles.error || logs.error || overrides.error || programs.error;
    if (firstError) return { ok: false, error: firstError.message, roster: [], logs: {}, overrides: {}, programs: [] };

    // A wearable failure must not blank the dashboard. Training data is the
    // point of this page; recovery is an addition to it, so an error here
    // degrades to "no wearable data" and the rest still renders.
    const wearableError = connections.error || wDays.error || wWorkouts.error;
    // Same for consents: a failed read shows "could not load", never a blank page.
    const consentError = consents.error ? consents.error.message : null;

    const roster = buildRoster(me, links.data || [], profiles.data || [], logs.data || []);
    return {
      ok: true,
      error: null,
      roster,
      logs: groupByUser(logs.data || []),
      overrides: groupByUser(overrides.data || []),
      programs: programs.data || [],
      wearables: {
        error: wearableError ? wearableError.message : null,
        connections: connections.data || [],
        days: groupByUser(wDays.data || []),
        workouts: groupByUser(wWorkouts.data || []),
        // A failed read falls back to the typed values, nothing more.
        garminVo2: groupByUser(garminVo2.error ? [] : garminVo2.data || []),
      },
      consents: {
        error: consentError,
        byUser: groupByUser(consentError ? [] : consents.data || []),
      },
      // And for intakes: a failed read is an error on the card, nothing more.
      intakes: {
        error: intakes.error ? intakes.error.message : null,
        byClient: Object.fromEntries((intakes.error ? [] : intakes.data || []).map((r) => [r.client_id, r])),
      },
    };
  } catch (e) {
    return { ok: false, error: "Could not reach the server.", roster: [], logs: {}, overrides: {}, programs: [] };
  }
}

function groupByUser(rows) {
  const out = {};
  rows.forEach((r) => {
    if (!out[r.user_id]) out[r.user_id] = [];
    out[r.user_id].push(r);
  });
  return out;
}

/**
 * Who this coach can see, and in what state.
 *
 * Three states have to stay distinguishable, because two of them render
 * identically if you aren't deliberate:
 *
 *   "ok"      — sharing on, data may or may not exist
 *   "paused"  — sharing switched off by the client
 *   "unnamed" — sharing on, but no profiles row exists for them
 *
 * The paused case is readable at all only because `coach_links_select` is
 * (coach_id = auth.uid() OR client_id = auth.uid()) with no sharing
 * condition — so the link row survives even when the person's profile and
 * every row of their data becomes invisible. That is what lets the dashboard
 * say "sharing paused" instead of the much worse "no data yet".
 *
 * The coach's own entry is built from the session, never from coach_links.
 * A self-link must never exist: is_coach_of() requires sharing_enabled, so
 * switching your own sharing off would make you vanish from your own
 * dashboard.
 */
function buildRoster(me, links, profiles, logRows) {
  const nameById = {};
  profiles.forEach((p) => (nameById[p.id] = p.display_name));

  const dayCount = {};
  logRows.forEach((r) => (dayCount[r.user_id] = (dayCount[r.user_id] || 0) + 1));

  const self = {
    id: me.id,
    name: nameById[me.id] || localPart(me.email) || "You",
    named: Boolean(nameById[me.id]),
    isSelf: true,
    state: "ok",
    sharing: null, // not applicable — own data arrives via the owner branch
    days: dayCount[me.id] || 0,
  };

  const clients = links
    .filter((l) => l.coach_id === me.id && l.client_id !== me.id)
    .map((l) => {
      const named = Boolean(nameById[l.client_id]);
      const paused = l.sharing_enabled === false;
      return {
        id: l.client_id,
        name: named ? nameById[l.client_id] : shortId(l.client_id),
        named,
        isSelf: false,
        state: paused ? "paused" : named ? "ok" : "unnamed",
        sharing: l.sharing_enabled !== false,
        // Coaching end date (yyyy-mm-dd) or null. Only a client has one: the
        // coach's own entry has no link, so nothing to end.
        endedAt: l.ended_at || null,
        days: dayCount[l.client_id] || 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return [self, ...clients];
}

function localPart(email) {
  if (!email || !email.includes("@")) return null;
  return email.split("@")[0];
}

/** A person with no profiles row shows as an ID — loudly unnamed, not blank. */
function shortId(id) {
  return "Client " + String(id).slice(0, 8);
}

/* ----------------------------- Writing (Phase 7) -------------------------- */

/**
 * Set or clear a client's coaching end date (Step 10 Phase 3). `end` is a
 * yyyy-mm-dd string, or null to clear. set_coaching_end is SECURITY DEFINER
 * and refuses anyone who is not this client's coach. Never throws.
 */
export async function setCoachingEnd(clientId, end, opts = {}) {
  if (!clientId) return { ok: false, error: "No client." };
  if (end != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(end))) {
    return { ok: false, error: "Pick a date first." };
  }
  const c = opts.client || getClient();
  if (!c) return { ok: false, error: "Not connected." };
  try {
    const { error } = await c.rpc("set_coaching_end", { p_client: clientId, p_end: end == null ? null : String(end) });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: "Could not reach the server." };
  }
}

/** One intake call by the coach. Never throws. */
async function intakeRpc(name, clientId, opts) {
  const c = opts.client || getClient();
  if (!c) return { ok: false, error: "Not connected." };
  try {
    const { error } = await c.rpc(name, { p_client: clientId });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: "Could not reach the server." };
  }
}

/** Ask an existing client for an intake, or reopen a closed one. */
export const openIntake = (clientId, opts = {}) => intakeRpc("open_intake", clientId, opts);

/** Delete a client's intake answers without publishing. */
export const closeIntake = (clientId, opts = {}) => intakeRpc("close_intake", clientId, opts);

/**
 * Asked immediately before publishing, because publishing deletes a client's
 * submitted answers and the dashboard may have loaded before they were sent.
 * `seenAt` is the submitted_at the coach has ticked as copied, or null.
 * Resolves to { ok: true }, or { ok: false, changed, error } when unseen
 * answers are waiting (changed) or the question could not be answered.
 * Reads only the dates, never the answers. Never throws.
 */
export async function checkIntakeSeen(clientId, seenAt, opts = {}) {
  const unknown = {
    ok: false, changed: false,
    error: "Could not check whether new intake answers have arrived, and publishing would delete them. Nothing was published. Try again.",
  };
  const c = opts.client || getClient();
  if (!c) return unknown;
  try {
    const { data, error } = await c.from("intakes").select("submitted_at, closed_at").eq("client_id", clientId);
    if (error || !Array.isArray(data)) return unknown;
    const row = data[0];
    if (!row || !row.submitted_at || row.closed_at || row.submitted_at === seenAt) return { ok: true };
    return {
      ok: false, changed: true,
      error: "New intake answers have arrived since you opened this page. Nothing was published. Read them on the Overview tab first.",
    };
  } catch (e) {
    return unknown;
  }
}

/**
 * Create a new client through the client-invite function (Step 10 Phase 4a).
 * Resolves to { ok, name, email, intake_url, client_id } or { ok: false, error }
 * with the function's own text. Sends no email. Never throws.
 */
export async function inviteClient(email, name, opts = {}) {
  const c = opts.client || getClient();
  if (!c) return { ok: false, error: "Not connected." };
  try {
    const { data, error } = await c.functions.invoke("client-invite", { body: { email, name } });
    if (!error) return data && data.ok ? data : { ok: false, error: (data && data.error) || "No answer from the server." };
    // A refusal arrives as a non-2xx answer whose body is in error.context.
    let text = null;
    try {
      text = (await error.context.json()).error;
    } catch (e) {
      /* no readable body: the call never got an answer */
    }
    return { ok: false, error: text || "No answer from the server. Reload and check the client list before trying again." };
  } catch (e) {
    return { ok: false, error: "Could not reach the server." };
  }
}

/**
 * Insert one new program version. Never an UPDATE of the row in force —
 * versions are forward-only and a new version is a new row. The unique index
 * `(assigned_to, effective_from)` is the backstop; `preflight()` in
 * publish.js is what gives the coach a readable answer before it fires.
 *
 * One of the few writes this dashboard performs (the others: deleteFutureVersion,
 * which removes only a version not yet in force; setCoachingEnd, which sets the
 * coaching end date on the coach's own link row; openIntake, closeIntake and
 * inviteClient). Everything else is read-only,
 * and that is deliberate: coach access to a client's *logs* stays read-only
 * by design. A program is the coach's own row, not the client's data.
 */
export async function insertProgramVersion(row) {
  if (!row || !row.id || !row.assigned_to || !row.effective_from) {
    return { ok: false, error: "Nothing to publish — run the check first." };
  }
  const c = getClient();
  if (!c) return { ok: false, error: "Not connected." };

  try {
    const { data, error } = await c.from("programs").insert(row).select("id, name, effective_from").single();
    if (error) {
      // The two failures that will actually happen both have unhelpful native
      // text, so they are named here rather than passed through raw.
      if (error.code === "23505") {
        return {
          ok: false,
          error:
            "A version already exists for that client on that date, or that program id is taken. Reload and pick another date.",
        };
      }
      if (error.code === "42501" || /row-level security/i.test(error.message || "")) {
        return {
          ok: false,
          error:
            "The database refused the write. The usual cause is that this client has paused sharing — coach permissions require sharing to be on (is_coach_of checks sharing_enabled).",
        };
      }
      return { ok: false, error: error.message };
    }
    return { ok: true, row: data };
  } catch (e) {
    return { ok: false, error: "Could not reach the server." };
  }
}

/**
 * May this version be deleted? Only one that has not yet taken effect:
 * `effective_from` strictly after today (local date). An in-force or past
 * version is never deletable — removing it would re-score history.
 * "-infinity" and anything that is not a yyyy-mm-dd date are never deletable.
 */
export function canDeleteVersion(row, today = new Date()) {
  const from = row && row.effective_from;
  if (typeof from !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(from)) return false;
  return from.slice(0, 10) > dateKey(today);
}

/**
 * Delete one not-yet-effective version (P4, 5 Oct 2026). The query itself
 * carries the date guard, so an in-force or past row is refused here even
 * before the database's delete policy refuses it. Never throws.
 *
 * `opts.client` and `opts.today` exist for the tests.
 */
export async function deleteFutureVersion(id, opts = {}) {
  if (!id) return { ok: false, error: "No version to delete." };
  const c = opts.client || getClient();
  if (!c) return { ok: false, error: "Not connected." };
  const todayKey = dateKey(opts.today || new Date());
  try {
    const { data, error } = await c
      .from("programs")
      .delete()
      .eq("id", id)
      .gt("effective_from", todayKey)
      .select("id, effective_from");
    if (error) return { ok: false, error: error.message };
    if (!data || data.length === 0) {
      return { ok: false, error: `Nothing deleted: ${id} is already in force, in the past, or gone. Reload.` };
    }
    return { ok: true, row: data[0] };
  } catch (e) {
    return { ok: false, error: "Could not reach the server." };
  }
}
