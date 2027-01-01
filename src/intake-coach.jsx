// Coach's side of the client intake (Step 10 Phase 4a): inviting a client, the
// Intake card on the Overview, and the warning before publishing — publishing
// deletes the answers (a database trigger does it, not this app).
//
// Answers are health data written by a client. They are rendered as plain text
// and never written to storage, the URL or the console.

import React, { useRef, useState } from "react";
import { inviteClient, openIntake, closeIntake, checkIntakeSeen } from "./core/data.js";
import { fmtDate } from "./core/consent-view.js";
import { INTAKE_SECTIONS, reviewRows } from "./core/intake-questions.js";
import { THEME as T, FONT_DISPLAY, FONT_BODY } from "./config.jsx";

/** What John sends the client himself; the invite function sends no email. */
export function inviteMessage(lang, { name, email, intake_url }) {
  return lang === "fi"
    ? `Hei ${name}! Tässä linkki alkukartoitukseen: ${intake_url}\nKirjaudu sähköpostiosoitteella ${email}, niin saat koodin sähköpostiisi.\nVastaaminen vie noin 10 minuuttia. – Juha`
    : `Hi ${name}! Here is the link to your intake: ${intake_url}\nSign in with ${email} and you will get a code by email.\nIt takes about 10 minutes. – Juha`;
}

export const isSubmitted = (row) => Boolean(row && row.submitted_at && !row.closed_at);

/* ------------------------------ publish warning --------------------------- */

/**
 * While a submitted intake is open, publishing is blocked until the coach says
 * the answers have been copied. The tick belongs to one submission: if the
 * client sends changed answers, it has to be given again.
 *
 * `row` is what this page loaded, which can be old. So `check()` asks the
 * database once more right before the insert; publishing goes ahead only on
 * { ok: true }. The coach's own entry has no intake and is not asked about.
 */
export function useIntakeGate(person, row) {
  const [tickedFor, setTickedFor] = useState(null);
  const pending = isSubmitted(row);
  const ticked = pending && tickedFor === row.submitted_at;
  const seenAt = ticked ? row.submitted_at : null;
  return {
    name: person.name, pending, ticked, seenAt, blocked: pending && !ticked,
    tick: (on) => setTickedFor(on ? row.submitted_at : null),
    check: () => (person.isSelf ? Promise.resolve({ ok: true }) : checkIntakeSeen(person.id, seenAt)),
  };
}

export function IntakeWarning({ gate }) {
  if (!gate.pending) return null;
  return (
    <div data-part="intake-warning" style={{ borderColor: T.warn }} className="rounded-lg border px-2.5 py-2 mt-3">
      <p style={{ color: T.warn }} className="text-[11px] leading-relaxed">
        Publishing deletes {gate.name}'s intake answers. Copy the injury and health details that matter into the
        programme first.
      </p>
      <label style={{ color: T.textPrimary }} className="flex items-start gap-2 text-[11px] font-semibold mt-2">
        <input type="checkbox" checked={gate.ticked} onChange={(e) => gate.tick(e.target.checked)} style={{ accentColor: T.accent }} className="mt-0.5" />
        I have copied what matters
      </label>
    </div>
  );
}

/* ---------------------------------- invite -------------------------------- */

export function InvitePanel({ onClose, onInvited }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const running = useRef(false); // set at once; `busy` only after a render

  const submit = async (e) => {
    e.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    const r = await inviteClient(email.trim(), name.trim());
    running.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setDone(r);
    onInvited(r);
  };

  return (
    <section data-part="invite" style={{ background: T.card, borderColor: T.border }} className="rounded-xl border px-4 py-3 mb-4 max-w-xl">
      <div className="flex items-baseline justify-between gap-3">
        <h3 style={{ fontFamily: FONT_DISPLAY, color: T.textPrimary }} className="text-sm font-bold">
          {done ? `${done.name} is added` : "Invite a client"}
        </h3>
        <button type="button" onClick={onClose} style={{ color: T.textSecondary }} className="text-xs font-semibold focus:outline-none focus-visible:underline">
          Close
        </button>
      </div>
      {done ? (
        <>
          <p style={{ color: T.textSecondary }} className="text-xs mt-1">No email has been sent. Send one of these to {done.name}:</p>
          {["fi", "en"].map((lang) => (
            <div key={lang} style={{ borderColor: T.border }} className="rounded-lg border px-3 py-2 mt-2">
              <p lang={lang} data-message={lang} style={{ color: T.textPrimary }} className="text-xs whitespace-pre-wrap break-words mb-2">{inviteMessage(lang, done)}</p>
              <CopyButton text={inviteMessage(lang, done)}>Copy</CopyButton>
            </div>
          ))}
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <p style={{ color: T.textSecondary }} className="text-xs mt-1">
            Creates the account and an open intake. No email is sent: you get a message to send yourself.
          </p>
          {[["invite-name", "First name", "text", name, setName, 60], ["invite-email", "Email", "email", email, setEmail, 254]].map(([id, label, type, value, set, max]) => (
            <div key={id} className="mt-2">
              <label htmlFor={id} style={{ color: T.textSecondary }} className="text-[11px] block mb-1">{label}</label>
              <input
                id={id} type={type} value={value} maxLength={max} autoComplete="off" disabled={busy} onChange={(e) => set(e.target.value)}
                style={{ fontFamily: FONT_BODY, color: T.textPrimary, background: T.bg, borderColor: T.border }}
                className="w-full text-sm px-3 py-2 rounded-lg border focus:outline-none focus-visible:ring-2"
              />
            </div>
          ))}
          <button
            type="submit"
            disabled={busy || !name.trim() || !email.trim()}
            style={{ background: T.accent, color: T.onAccent, opacity: busy || !name.trim() || !email.trim() ? 0.5 : 1 }}
            className="mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2"
          >
            {busy ? "Inviting…" : "Invite"}
          </button>
          {error && <p role="alert" style={{ color: T.warn }} className="text-xs mt-2">{error}</p>}
        </form>
      )}
    </section>
  );
}

function CopyButton({ text, children }) {
  const [state, setState] = useState(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("Copied");
    } catch (e) {
      setState("Could not copy");
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <SmallButton onClick={copy}>{children}</SmallButton>
      {state && <span role="status" style={{ color: state === "Copied" ? T.good : T.warn }} className="text-[11px]">{state}</span>}
    </span>
  );
}

function SmallButton({ children, onClick, disabled, warn }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ borderColor: warn ? T.warn : T.border, color: warn ? T.warn : T.textPrimary, opacity: disabled ? 0.5 : 1 }}
      className="text-xs font-semibold px-3 py-1 rounded-lg border focus:outline-none focus-visible:ring-2"
    >
      {children}
    </button>
  );
}

/* ----------------------------------- card --------------------------------- */

const CLOSED_BECAUSE = {
  programme: "programme published, answers deleted",
  withdrawn: "consent withdrawn, answers deleted",
  coach: "answers deleted by you",
};

export function IntakeCard({ person, row, error, invite, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState(null);
  const submitted = isSubmitted(row);
  const waiting = Boolean(row && !row.submitted_at && !row.closed_at);

  const run = async (call) => {
    setBusy(true);
    setProblem(null);
    const r = await call(person.id);
    setBusy(false);
    setAsking(false);
    if (!r.ok) return setProblem(r.error || "That did not work.");
    onChanged();
  };

  const state = submitted
    ? `Answers received ${fmtDate(row.submitted_at)}`
    : waiting
    ? `Waiting for answers since ${fmtDate(row.opened_at)}`
    : row
    ? `Closed ${fmtDate(row.closed_at)} · ${CLOSED_BECAUSE[row.close_reason] || "answers deleted"}`
    : "Not asked for yet";

  return (
    <section data-intake-card="" style={{ background: T.card, borderColor: T.border }} className="rounded-xl border px-4 py-3 min-w-0">
      <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
        <h3 style={{ fontFamily: FONT_DISPLAY, color: T.textPrimary }} className="text-sm font-bold">Intake</h3>
        {error ? (
          <span style={{ color: T.warn }} className="text-xs">Could not load the intake: {error}</span>
        ) : (
          <>
            <span style={{ color: submitted ? T.good : T.textSecondary }} className="text-xs">{state}</span>
            {!submitted && !waiting && <SmallButton onClick={() => run(openIntake)} disabled={busy}>Ask for an intake</SmallButton>}
            {waiting && invite && ["fi", "en"].map((lang) => (
              <CopyButton key={lang} text={inviteMessage(lang, invite)}>Copy message ({lang.toUpperCase()})</CopyButton>
            ))}
          </>
        )}
      </div>
      {!error && submitted && (
        <>
          <details className="mt-2">
            <summary style={{ color: T.textSecondary }} className="text-xs font-semibold cursor-pointer">Show answers</summary>
            <Answers answers={row.answers} />
          </details>
          <div className="flex items-center gap-2 flex-wrap mt-3">
            {asking ? (
              <>
                <span style={{ color: T.warn }} className="text-xs">Delete {person.name}'s answers? This cannot be undone.</span>
                <SmallButton warn onClick={() => run(closeIntake)} disabled={busy}>{busy ? "Deleting…" : "Confirm"}</SmallButton>
                <SmallButton onClick={() => setAsking(false)} disabled={busy}>Cancel</SmallButton>
              </>
            ) : (
              <SmallButton warn onClick={() => setAsking(true)}>Delete answers</SmallButton>
            )}
          </div>
        </>
      )}
      {problem && <p role="alert" style={{ color: T.warn }} className="text-xs mt-2">{problem}</p>}
    </section>
  );
}

export function Answers({ answers }) {
  const rows = reviewRows(answers, "en");
  return INTAKE_SECTIONS.map((s) => (
    <div key={s.id} className="mt-3">
      <h4 style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">{s.en}</h4>
      <dl>
        {rows.filter((r) => r.section === s.id).map((r) => (
          <div key={r.n} data-answer={r.n} style={{ borderColor: T.border }} className="border-t py-2 mt-1">
            <dt style={{ color: T.textSecondary }} className="text-xs">
              {r.n}. {r.question}{" "}
              <span style={{ color: T.textMuted, borderColor: T.border }} className="inline-block text-[10px] px-1.5 rounded-full border">{r.use}</span>
            </dt>
            <dd style={{ color: r.text === null ? T.textMuted : T.textPrimary }} className="text-sm mt-0.5 whitespace-pre-wrap break-words">
              {r.text === null ? "—" : r.text}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  ));
}
