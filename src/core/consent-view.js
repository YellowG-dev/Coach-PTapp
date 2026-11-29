// How a client's consents and coaching end date read on the Overview
// (Step 10 Phase 3). Pure: no React, no network, testable in plain node.
//
// The rule itself — current / outdated / none — is consentState() in
// consent.js, shared byte-for-byte with the four client apps, so the coach and
// the client can never disagree about what "given" means.

import { consentState } from "./consent.js";

/** Months of cloud data kept after coaching ends (Phase 0 P3). */
export const RETENTION_MONTHS = 6;

/** A timestamp or yyyy-mm-dd as d.m.yyyy (local date), or "—". */
export function fmtDate(v) {
  if (v == null || v === "") return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  if (m) return `${Number(m[3])}.${Number(m[2])}.${m[1]}`; // a plain date: no timezone shift
  const d = new Date(v);
  if (isNaN(d.getTime())) return "—";
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

/**
 * One line per consent, for the Overview card.
 * Returns { C1: { status, text, tone }, C2: {...} } where status is
 * "given" | "outdated" | "withdrawn" | "none" and tone is a Tag tone.
 */
export function consentSummary(rows) {
  const st = consentState(rows || []);
  const out = {};
  for (const code of ["C1", "C2"]) {
    const d = st.detail[code];
    if (st[code] === "current") out[code] = { status: "given", text: `given ${fmtDate(d.given_at)}`, tone: "good" };
    else if (st[code] === "outdated") out[code] = { status: "outdated", text: `outdated (version ${d.text_version})`, tone: "warn" };
    else if (d.end_reason === "withdrawn") out[code] = { status: "withdrawn", text: `withdrawn ${fmtDate(d.ended_at)}`, tone: "warn" };
    else out[code] = { status: "none", text: "none", tone: "quiet" };
  }
  return out;
}

/**
 * The date cloud data falls due for deletion: `end` (yyyy-mm-dd) plus
 * RETENTION_MONTHS calendar months. A day the target month lacks is clamped to
 * its last day (31 Aug + 6 months = 28 or 29 Feb). Null for no or bad input.
 */
export function deletionDue(end, months = RETENTION_MONTHS) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(end || ""));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1 + months, d = Number(m[3]);
  const ty = y + Math.floor(mo / 12), tm = ((mo % 12) + 12) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, "0");
  return `${ty}-${pad(tm + 1)}-${pad(Math.min(d, last))}`;
}
