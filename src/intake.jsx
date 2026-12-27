// The client's intake page, coach.yellowg.fi/intake.html (Step 10 Phase 4a).
//
// Sign in with an emailed code → consent C1 → five steps of questions → send.
// Nothing typed here leaves the phone before C1 is given and Send is pressed.
// A failed read is always its own screen: showing an empty form instead could
// make someone overwrite answers they have already sent.

import React, { useState, useEffect, useRef } from "react";
import {
  currentUser, onAuthChange, sendCode, verifyCode, signOut, loadOwn, giveC1, withdrawC1, submitIntake,
  readDraft, writeDraft, removeDraft,
} from "./core/intake-client.js";
import { CONSENT_TEXTS, NOTICE_URL, consentState } from "./core/consent.js";
import { INTAKE_SECTIONS, MAX_TEXT, visibleSections, problems } from "./core/intake-questions.js";
import { THEME as T, FONT_DISPLAY, FONT_BODY } from "./config.jsx";

const TEXT = {
  fi: {
    title: "Alkukartoitus", loading: "Ladataan…", language: "Kieli",
    signInIntro: "Kirjaudu kutsussa mainitulla sähköpostiosoitteella. Lähetämme siihen koodin.",
    email: "Sähköposti", sendCode: "Lähetä koodi", sending: "Lähetetään…",
    badEmail: "Tarkista sähköpostiosoite.",
    unknown: "Tätä osoitetta ei ole kutsuttu. Tarkista osoite tai kysy Juhalta.",
    sendFailed: "Koodin lähetys ei onnistunut. Odota hetki ja yritä uudelleen.",
    codeSent: (e) => `Lähetimme 6-numeroisen koodin osoitteeseen ${e}.`,
    code: "Koodi", signIn: "Kirjaudu", signingIn: "Kirjaudutaan…",
    codeFailed: "Kirjautuminen ei onnistunut. Tarkista koodi tai pyydä uusi.", otherEmail: "Vaihda osoite tai pyydä uusi koodi",
    loadFailed: "Tietojasi ei voitu ladata. Tarkista yhteys ja yritä uudelleen.", retry: "Yritä uudelleen",
    noRow: "Sinulle ei ole avointa alkukartoitusta.",
    closed: "Kiitos, ohjelmasi on tekeillä tai valmis. Vastauksesi on poistettu.",
    agree: "Annan suostumukseni", continue: "Jatka", notice: "Tietosuojaseloste",
    consentFailed: "Suostumusta ei voitu tallentaa. Yritä uudelleen.",
    step: (n, of) => `Vaihe ${n}/${of}`, required: "pakollinen", back: "Takaisin", next: "Seuraava", send: "Lähetä",
    why: { required: "Vastaa tähän ennen kuin jatkat.", invalid: "Tarkista tämä vastaus." },
    range: (f) => `Anna luku väliltä ${f.min}–${f.max}.`,
    submitFailed: "Lähetys ei onnistunut. Vastauksesi ovat tallessa tällä laitteella. Yritä uudelleen.",
    sent: "Kiitos! Vastauksesi on lähetetty Juhalle. Voit muuttaa niitä, kunnes ohjelmasi on valmis.",
    edit: "Muokkaa vastauksia", unsent: "Sinulla on muutoksia, joita ei ole lähetetty.",
    signOut: "Kirjaudu ulos", withdraw: "Peruuta suostumus",
    withdrawText: "Suostumuksen peruuttaminen päättää valmennuksen. Vastauksesi poistetaan heti, Juha menettää pääsyn tietoihisi ja sinut kirjataan ulos.",
    cancel: "Älä peruuta", withdrawFailed: "Suostumusta ei voitu peruuttaa. Yritä uudelleen.",
    withdrawn: "Suostumus on peruutettu ja vastauksesi on poistettu.",
  },
  en: {
    title: "Intake", loading: "Loading…", language: "Language",
    signInIntro: "Sign in with the email address given in your invitation. We will send a code to it.",
    email: "Email", sendCode: "Send code", sending: "Sending…",
    badEmail: "Check the email address.",
    unknown: "This address has not been invited. Check it, or ask Juha.",
    sendFailed: "The code could not be sent. Wait a moment and try again.",
    codeSent: (e) => `We sent a 6-digit code to ${e}.`,
    code: "Code", signIn: "Sign in", signingIn: "Signing in…",
    codeFailed: "Sign-in did not work. Check the code or ask for a new one.", otherEmail: "Change the address or get a new code",
    loadFailed: "Your details could not be loaded. Check your connection and try again.", retry: "Retry",
    noRow: "You have no open intake.",
    closed: "Thank you. Your programme is being made or is ready. Your answers have been deleted.",
    agree: "I give my consent", continue: "Continue", notice: "Privacy notice",
    consentFailed: "Your consent could not be saved. Try again.",
    step: (n, of) => `Step ${n} of ${of}`, required: "required", back: "Back", next: "Next", send: "Send",
    why: { required: "Answer this before you continue.", invalid: "Check this answer." },
    range: (f) => `Give a number from ${f.min} to ${f.max}.`,
    submitFailed: "Sending did not work. Your answers are safe on this device. Try again.",
    sent: "Thank you! Your answers have been sent to Juha. You can change them until your programme is ready.",
    edit: "Edit answers", unsent: "You have changes that have not been sent.",
    signOut: "Sign out", withdraw: "Withdraw consent",
    withdrawText: "Withdrawing consent ends coaching. Your answers are deleted at once, Juha loses access to your data, and you are signed out.",
    cancel: "Keep consent", withdrawFailed: "Your consent could not be withdrawn. Try again.",
    withdrawn: "Your consent has been withdrawn and your answers have been deleted.",
  },
};

const defaultLang = () => (/^fi/i.test((typeof navigator !== "undefined" && navigator.language) || "") ? "fi" : "en");

export default function IntakePage() {
  const [lang, setLang] = useState(defaultLang);
  const [checking, setChecking] = useState(true);
  const [userId, setUserId] = useState(null);
  const [own, setOwn] = useState(null); // null = loading, else loadOwn()'s result
  const [loadKey, setLoadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState(null); // key of a message for the sign-in screen
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${TEXT[lang].title} — yellowg PT`;
  }, [lang]);

  // Only the id is kept: a silent token refresh brings a new user object, and
  // that must not reload the page under someone who is typing.
  useEffect(() => {
    let dead = false;
    const take = (u) => {
      if (dead) return;
      setUserId(u ? u.id : null);
      setChecking(false);
    };
    currentUser().then(take);
    const stop = onAuthChange(take);
    return () => {
      dead = true;
      stop();
    };
  }, []);

  useEffect(() => {
    setOwn(null);
    setEditing(false);
    if (!userId) return undefined;
    let dead = false;
    setFlash(null);
    loadOwn(userId).then((r) => !dead && setOwn(r));
    return () => {
      dead = true;
    };
  }, [userId, loadKey]);

  const reload = () => setLoadKey((k) => k + 1);
  const leave = async (message) => {
    removeDraft(userId);
    await signOut();
    setFlash(message || null);
    setUserId(null);
  };

  const c1 = own && own.ok ? consentState(own.consents).C1 : "none";
  const row = own && own.ok ? own.intake : null;

  let screen;
  if (checking || (userId && !own)) screen = <Para muted>{t.loading}</Para>;
  else if (!userId) screen = <SignIn t={t} flash={flash && t[flash]} />;
  else if (!own.ok)
    screen = (
      <>
        <Para role="alert">{t.loadFailed}</Para>
        <Button onClick={reload}>{t.retry}</Button>
      </>
    );
  else if (!row) screen = <Para>{t.noRow}</Para>;
  else if (row.closed_at) screen = <Para>{row.close_reason === "withdrawn" ? t.withdrawn : t.closed}</Para>;
  else if (c1 !== "current") screen = <Consent t={t} lang={lang} onGiven={reload} />;
  else if (row.submitted_at && !editing)
    screen = <Sent t={t} unsent={Boolean(readDraft(userId, row.submitted_at))} onEdit={() => setEditing(true)} />;
  else
    screen = (
      <Form
        key={`${userId}-${row.submitted_at}`}
        t={t}
        lang={lang}
        userId={userId}
        row={row}
        onBackOut={row.submitted_at ? () => setEditing(false) : null}
        onSent={(answers, at) => {
          setOwn({ ...own, intake: { ...row, answers, submitted_at: at } });
          setEditing(false);
        }}
      />
    );

  return (
    <div style={{ background: T.bg, color: T.textPrimary, fontFamily: FONT_BODY, minHeight: "100vh" }}>
      <div className="max-w-md mx-auto px-5 py-6">
        <header className="flex items-center justify-between gap-4 mb-6">
          <h1 style={{ fontFamily: FONT_DISPLAY }} className="text-2xl font-bold">
            {t.title}
          </h1>
          <div role="group" aria-label={t.language} className="flex gap-1">
            {["fi", "en"].map((l) => (
              <button
                key={l}
                type="button"
                lang={l}
                aria-label={l === "fi" ? "Suomeksi" : "In English"}
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                style={{ borderColor: lang === l ? T.accent : T.border, color: lang === l ? T.textPrimary : T.textSecondary }}
                className="min-w-11 min-h-11 rounded-lg border text-sm font-semibold focus:outline-none focus-visible:ring-2"
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>
        <main>{screen}</main>
        {userId && <Footer t={t} canWithdraw={c1 !== "none"} onLeave={leave} />}
      </div>
    </div>
  );
}

/* --------------------------------- screens -------------------------------- */

function SignIn({ t, flash }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // key into t, so it follows the language

  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(address)) return setError("badEmail");
    setBusy(true);
    setError(null);
    const r = await sendCode(address);
    setBusy(false);
    if (r.ok) setSentTo(address);
    else setError(r.unknown ? "unknown" : "sendFailed");
  };
  const verify = async (e) => {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    const r = await verifyCode(sentTo, code);
    // On success the auth listener replaces this screen.
    setBusy(false);
    if (!r.ok) setError("codeFailed");
  };

  if (!sentTo) {
    return (
      <form onSubmit={send} noValidate>
        {flash && <Para role="status">{flash}</Para>}
        <Para muted>{t.signInIntro}</Para>
        <Label htmlFor="email">{t.email}</Label>
        <Input id="email" type="email" autoComplete="email" value={email} onChange={setEmail} invalid={Boolean(error)} describedBy="signin-error" />
        <ErrorText id="signin-error">{error && t[error]}</ErrorText>
        <Button type="submit" disabled={busy}>{busy ? t.sending : t.sendCode}</Button>
      </form>
    );
  }
  return (
    <form onSubmit={verify} noValidate>
      <Para role="status">{t.codeSent(sentTo)}</Para>
      <Label htmlFor="code">{t.code}</Label>
      <Input
        id="code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code}
        onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} invalid={Boolean(error)} describedBy="signin-error"
      />
      <ErrorText id="signin-error">{error && t[error]}</ErrorText>
      <Button type="submit" disabled={busy || code.length !== 6}>{busy ? t.signingIn : t.signIn}</Button>
      <Button quiet onClick={() => { setSentTo(null); setCode(""); setError(null); }}>{t.otherEmail}</Button>
    </form>
  );
}

function Consent({ t, lang, onGiven }) {
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    if (busy || !ticked) return;
    setBusy(true);
    setFailed(false);
    const r = await giveC1(lang);
    setBusy(false);
    if (r.ok) onGiven();
    else setFailed(true);
  };
  return (
    <section>
      <Heading>{CONSENT_TEXTS.C1[`title_${lang}`]}</Heading>
      <Para>{CONSENT_TEXTS.C1[lang]}</Para>
      <NoticeLink t={t} />
      <label
        style={{ background: T.card, borderColor: ticked ? T.accent : T.border }}
        className="flex items-center gap-3 min-h-12 px-4 py-3 mt-4 rounded-xl border text-base cursor-pointer has-[:focus-visible]:ring-2"
      >
        <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} style={{ accentColor: T.accent }} className="w-5 h-5 shrink-0" />
        {t.agree}
      </label>
      <ErrorText>{failed && t.consentFailed}</ErrorText>
      <Button onClick={go} disabled={busy || !ticked}>{t.continue}</Button>
    </section>
  );
}

function Sent({ t, unsent, onEdit }) {
  return (
    <section>
      <Para role="status">{t.sent}</Para>
      {unsent && <Para muted>{t.unsent}</Para>}
      <Button onClick={onEdit}>{t.edit}</Button>
    </section>
  );
}

function Footer({ t, canWithdraw, onLeave }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const r = await withdrawC1();
    if (r.ok) return onLeave("withdrawn");
    setBusy(false);
    setFailed(true);
  };
  const link = "min-h-11 text-sm underline focus:outline-none focus-visible:ring-2 rounded";
  return (
    <footer style={{ borderColor: T.border, color: T.textSecondary }} className="mt-10 pt-3 border-t">
      <div className="flex flex-wrap items-center gap-x-5">
        <NoticeLink t={t} />
        <button type="button" onClick={() => onLeave()} className={link}>{t.signOut}</button>
        {canWithdraw && !asking && (
          <button type="button" onClick={() => setAsking(true)} className={link}>{t.withdraw}</button>
        )}
      </div>
      {canWithdraw && asking && (
        <div role="group" aria-label={t.withdraw} style={{ borderColor: T.warn, background: T.card }} className="rounded-xl border p-4 mt-3">
          <Para>{t.withdrawText}</Para>
          <ErrorText>{failed && t.withdrawFailed}</ErrorText>
          <Button warn onClick={withdraw} disabled={busy}>{t.withdraw}</Button>
          <Button quiet onClick={() => { setAsking(false); setFailed(false); }} disabled={busy}>{t.cancel}</Button>
        </div>
      )}
    </footer>
  );
}

/* ----------------------------------- form --------------------------------- */

function Form({ t, lang, userId, row, onBackOut, onSent }) {
  const last = INTAKE_SECTIONS.length - 1;
  const [start] = useState(() => readDraft(userId, row.submitted_at));
  const [answers, setAnswers] = useState(() => (start ? start.answers : row.answers || {}));
  const [step, setStep] = useState(() => (start && Number.isInteger(start.step) ? Math.min(Math.max(start.step, 0), last) : 0));
  const [tried, setTried] = useState(false); // problems show once Next has been pressed
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef(null);
  const moved = useRef(false);

  const save = (nextAnswers, nextStep) => writeDraft(userId, { base: row.submitted_at, step: nextStep, answers: nextAnswers });
  const set = (id, value) => {
    const next = { ...answers, [id]: value };
    setAnswers(next);
    save(next, step);
  };

  const section = visibleSections(answers)[step];
  const stepOf = (id) => INTAKE_SECTIONS.findIndex((s) => s.questions.some((q) => q.fields.some((f) => f.id === id)));
  const all = problems(answers);
  const why = {};
  all.filter((p) => stepOf(p.id) === step).forEach((p) => (why[p.id] = p.why));

  const go = (n) => {
    if (n !== step) save(answers, n);
    moved.current = true;
    setStep(n);
    setTried(false);
    setFailed(false);
  };
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    if (heading.current) heading.current.focus({ preventScroll: true });
  }, [step]);

  // After a blocked Next or Send, bring the first problem into view.
  const [nudge, setNudge] = useState(0);
  useEffect(() => {
    if (!nudge) return;
    const el = document.querySelector('[data-problem="1"]');
    if (el) {
      el.scrollIntoView({ block: "center" });
      const input = el.querySelector("input, textarea");
      if (input) input.focus({ preventScroll: true });
    }
  }, [nudge]);
  const block = () => {
    setTried(true);
    setNudge((n) => n + 1);
  };

  const forward = async () => {
    if (busy) return;
    if (Object.keys(why).length) return block();
    if (step < last) return go(step + 1);
    if (all.length) {
      go(stepOf(all[0].id));
      return block();
    }
    setBusy(true);
    setFailed(false);
    const r = await submitIntake(answers, lang);
    setBusy(false);
    if (!r.ok) return setFailed(true); // the draft and the form stay
    removeDraft(userId);
    onSent(answers, r.data);
  };

  const back = step > 0 ? () => go(step - 1) : onBackOut;
  return (
    // No submit button, so Enter in a field can never send: only Send does.
    <form noValidate onSubmit={(e) => e.preventDefault()}>
      <p style={{ color: T.textSecondary }} className="text-sm">{t.step(step + 1, last + 1)}</p>
      <div
        role="progressbar" aria-label={t.title} aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={step + 1}
        style={{ background: T.border }} className="h-1.5 rounded-full overflow-hidden mt-2 mb-5"
      >
        <div style={{ background: T.accent, width: `${((step + 1) / (last + 1)) * 100}%` }} className="h-full" />
      </div>
      <Heading innerRef={heading}>{section[lang]}</Heading>
      {section[`note_${lang}`] && <Para muted>{section[`note_${lang}`]}</Para>}
      <fieldset disabled={busy} className="min-w-0">
        {section.questions.map((q) => (
          <Question key={q.n} q={q} t={t} lang={lang} answers={answers} set={set} why={tried ? why : {}} />
        ))}
      </fieldset>
      <ErrorText>{failed && t.submitFailed}</ErrorText>
      <div className="flex gap-3">
        {back && <Button quiet onClick={back} disabled={busy}>{t.back}</Button>}
        <Button onClick={forward} disabled={busy}>{step < last ? t.next : busy ? t.sending : t.send}</Button>
      </div>
    </form>
  );
}

function Question({ q, t, lang, answers, set, why }) {
  const qid = `q${q.n}`;
  const hint = q[`hint_${lang}`];
  // A field without its own label is labelled by the question itself.
  const bare = q.fields.find((f) => !f[lang]);
  const Title = bare && !bare.options ? "label" : "p";
  return (
    <div className="mb-7">
      <Title id={qid} {...(Title === "label" ? { htmlFor: `f-${bare.id}` } : {})} className="block text-base font-semibold leading-snug">
        {q[lang]}
        {bare && bare.required && <Required t={t} />}
      </Title>
      {hint && <p id={`${qid}-hint`} style={{ color: T.textSecondary }} className="text-sm mt-1">{hint}</p>}
      {q.fields.map((f) => (
        <Field key={f.id} f={f} qid={qid} hintId={hint ? `${qid}-hint` : null} t={t} lang={lang} value={answers[f.id]} set={set} why={why[f.id]} />
      ))}
    </div>
  );
}

function Field({ f, qid, hintId, t, lang, value, set, why }) {
  const id = `f-${f.id}`;
  const label = f[lang];
  const described = [hintId, why ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const message = why && (why === "invalid" && f.type === "number" ? t.range(f) : t.why[why]);
  const labelText = label && (
    <>
      {label}
      {f.unit ? ` (${f.unit})` : ""}
      {f.required && <Required t={t} />}
    </>
  );

  let control;
  if (f.options) {
    const multi = f.type === "multi";
    const picked = multi ? (Array.isArray(value) ? value : []) : value;
    const toggle = (opt) => {
      if (!multi) return set(f.id, opt.id);
      if (picked.includes(opt.id)) return set(f.id, picked.filter((x) => x !== opt.id));
      const alone = f.options.filter((x) => x.alone).map((x) => x.id);
      return set(f.id, opt.alone ? [opt.id] : [...picked.filter((x) => !alone.includes(x)), opt.id]);
    };
    control = (
      <div
        role={multi ? "group" : "radiogroup"}
        aria-labelledby={label ? `${qid} ${id}-label` : qid}
        aria-describedby={described}
        className="flex flex-wrap gap-2 mt-2"
      >
        {f.options.map((opt) => {
          const on = multi ? picked.includes(opt.id) : picked === opt.id;
          return (
            <label
              key={opt.id}
              style={{ background: on ? T.accent : T.card, color: on ? T.onAccent : T.textPrimary, borderColor: on ? T.accent : why ? T.warn : T.borderStrong }}
              className="relative inline-flex items-center justify-center min-h-11 min-w-11 px-4 rounded-full border text-base cursor-pointer has-[:focus-visible]:ring-2"
            >
              <input
                type={multi ? "checkbox" : "radio"} name={id} value={opt.id} checked={on} onChange={() => toggle(opt)}
                className="sr-only"
              />
              {opt[lang]}
            </label>
          );
        })}
      </div>
    );
  } else {
    const props = {
      id, value: value == null ? "" : String(value), onChange: (v) => set(f.id, v), invalid: Boolean(why), describedBy: described,
    };
    // Numbers are typed as text: a number input hides a bad value ("72,5" can
    // read as empty), and then nothing could tell the person about it.
    control =
      f.type === "longtext" ? <Input {...props} area maxLength={MAX_TEXT} />
      : f.type === "number" ? <Input {...props} type="text" inputMode="decimal" maxLength={10} />
      : f.type === "date" ? <Input {...props} type="date" />
      : <Input {...props} type="text" maxLength={MAX_TEXT} />;
  }
  return (
    <div data-field={f.id} data-problem={why ? "1" : undefined} className="mt-2">
      {label && (f.options ? <p id={`${id}-label`} style={{ color: T.textSecondary }} className="text-sm mt-3">{labelText}</p> : <Label htmlFor={id}>{labelText}</Label>)}
      {control}
      <ErrorText id={`${id}-error`}>{message}</ErrorText>
    </div>
  );
}

/* ------------------------------- small parts ------------------------------ */

const Required = ({ t }) => <span style={{ color: T.textSecondary }} className="text-sm font-normal"> · {t.required}</span>;

function Heading({ children, innerRef }) {
  return (
    <h2 ref={innerRef} tabIndex={-1} style={{ fontFamily: FONT_DISPLAY }} className="text-xl font-bold mb-3 focus:outline-none">
      {children}
    </h2>
  );
}

function Para({ children, muted, role }) {
  return (
    <p role={role} style={{ color: muted ? T.textSecondary : T.textPrimary }} className="text-base leading-relaxed mb-4">
      {children}
    </p>
  );
}

function Label({ htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} style={{ color: T.textSecondary }} className="block text-sm mt-3 mb-1">
      {children}
    </label>
  );
}

/** 16 px text on purpose: iPhones zoom into anything smaller. */
function Input({ id, value, onChange, invalid, describedBy, area, ...rest }) {
  const El = area ? "textarea" : "input";
  return (
    <El
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...(area ? { rows: 3 } : {})}
      {...rest}
      style={{ background: T.card, color: T.textPrimary, borderColor: invalid ? T.warn : T.borderStrong, fontFamily: FONT_BODY, colorScheme: "dark" }}
      className="block w-full min-h-12 px-3 py-2.5 mt-1 rounded-xl border text-base focus:outline-none focus-visible:ring-2"
    />
  );
}

function ErrorText({ id, children }) {
  return children ? (
    <p id={id} role="alert" style={{ color: T.warn }} className="text-sm mt-2">
      {children}
    </p>
  ) : null;
}

function Button({ children, onClick, type = "button", disabled, quiet, warn }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        background: quiet ? "transparent" : warn ? T.warn : T.accent,
        color: quiet ? T.textPrimary : T.onAccent,
        borderColor: quiet ? T.borderStrong : "transparent",
        opacity: disabled ? 0.5 : 1,
      }}
      className="w-full min-h-12 px-4 py-2.5 mt-4 rounded-xl border text-base font-semibold focus:outline-none focus-visible:ring-2"
    >
      {children}
    </button>
  );
}

function NoticeLink({ t }) {
  return (
    <a
      href={NOTICE_URL} target="_blank" rel="noopener noreferrer" style={{ color: T.accentAlt }}
      className="inline-flex items-center min-h-11 text-sm underline focus:outline-none focus-visible:ring-2 rounded"
    >
      {t.notice}
    </a>
  );
}
