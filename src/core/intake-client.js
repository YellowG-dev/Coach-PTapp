// The intake page's Supabase calls (Step 10 Phase 4a). Every function resolves
// to { ok, ... } and never throws; nothing here writes to the console.
//
// ITS OWN SESSION. Coach is served from the same address with the key
// "ptAppCoach_auth". Sharing that key would sign the coach out, or show him as
// the client, so this page keeps its session under its own key.

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config.jsx";
import { CONSENT_VERSION } from "./consent.js";
import { INTAKE_VERSION, cleanAnswers } from "./intake-questions.js";

export const INTAKE_AUTH_KEY = "ptAppIntake_auth";

let client = null;
function getClient() {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: INTAKE_AUTH_KEY },
    });
  }
  return client;
}

/** Runs a call; a thrown error (no network) becomes { ok: false }. */
async function attempt(fn) {
  try {
    const { data, error } = await fn(getClient());
    return error ? { ok: false, error: error.message || "", code: error.code || "" } : { ok: true, data };
  } catch (e) {
    return { ok: false, error: "", code: "" };
  }
}

/* --------------------------------- session -------------------------------- */

export async function currentUser() {
  const r = await attempt((c) => c.auth.getSession());
  return (r.ok && r.data && r.data.session && r.data.session.user) || null;
}

export function onAuthChange(handler) {
  const { data } = getClient().auth.onAuthStateChange((_event, session) => handler((session && session.user) || null));
  return () => data.subscription.unsubscribe();
}

/** Email a sign-in code. `unknown: true` = the address has no account. */
export async function sendCode(email) {
  const r = await attempt((c) =>
    c.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + window.location.pathname },
    })
  );
  // With shouldCreateUser false, an unknown address is refused as a sign-up.
  const unknown = !r.ok && (["otp_disabled", "signup_disabled", "user_not_found"].includes(r.code) || /signups not allowed/i.test(r.error));
  return { ok: r.ok, unknown };
}

export const verifyCode = (email, token) => attempt((c) => c.auth.verifyOtp({ email, token, type: "email" }));

/** Signs out on this device, also when the server cannot be reached. */
export async function signOut() {
  await attempt((c) => c.auth.signOut({ scope: "local" }));
  try {
    window.localStorage.removeItem(INTAKE_AUTH_KEY);
  } catch (e) {
    /* no storage */
  }
}

/* ---------------------------------- data ---------------------------------- */

/**
 * This person's own intake row (or null) and consent rows. Filtered by id on
 * purpose: a coach's account can also read their clients' rows, and must not
 * see one of those here as if it were their own.
 */
export async function loadOwn(userId) {
  const [intake, consents] = await Promise.all([
    attempt((c) =>
      c.from("intakes").select("client_id, opened_at, submitted_at, closed_at, close_reason, answers").eq("client_id", userId).maybeSingle()
    ),
    attempt((c) =>
      c.from("consents").select("user_id, code, text_version, language, given_at, ended_at, end_reason").eq("user_id", userId)
    ),
  ]);
  if (!intake.ok || !consents.ok) return { ok: false };
  return { ok: true, intake: intake.data || null, consents: consents.data || [] };
}

export const giveC1 = (language) =>
  attempt((c) => c.rpc("give_consent", { p_code: "C1", p_version: CONSENT_VERSION, p_language: language }));

export const withdrawC1 = () => attempt((c) => c.rpc("withdraw_consent", { p_code: "C1" }));

/** Sends the answers; `data` is the time the server stored them. */
export const submitIntake = (answers, language) =>
  attempt((c) => c.rpc("submit_intake", { p_answers: cleanAnswers(answers), p_version: INTAKE_VERSION, p_language: language }));

/* ---------------------------------- draft --------------------------------- */

// Kept on this phone only, so a closed tab loses nothing. `base` is the
// submitted_at the draft was started from: once newer answers have been sent
// (here or on another device), an older draft no longer applies.

const draftKey = (userId) => `ptAppIntake_draft_${userId}`;
const time = (v) => (v ? Date.parse(v) : null);

export function readDraft(userId, submittedAt) {
  try {
    const d = JSON.parse(window.localStorage.getItem(draftKey(userId)));
    return d && d.answers && typeof d.answers === "object" && time(d.base) === time(submittedAt) ? d : null;
  } catch (e) {
    return null;
  }
}

export function writeDraft(userId, draft) {
  try {
    window.localStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch (e) {
    /* the form works without storage */
  }
}

export function removeDraft(userId) {
  try {
    window.localStorage.removeItem(draftKey(userId));
  } catch (e) {
    /* no storage */
  }
}
