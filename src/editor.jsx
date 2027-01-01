import React, { useState, useCallback, useMemo, useEffect } from "react";
import { insertProgramVersion, canDeleteVersion } from "./core/data.js";
import { preflight } from "./core/publish.js";
import {
  openDraft, setBlockField, setExerciseField, listEditable,
  catalogue, takenExerciseIds, addExistingExercise, addNewExercise, removeExercise, moveExercise,
  addBlock, retireBlock, restoreBlock, setBlockCardio, setHrZones, standardHrZones, setCardioTypes, slugify,
  setScheduleCell, moveScheduleCell, setDayNote, copyWeek, weekFor, setOptionLabel, diffDefinitions, DOW_ORDER, DOW_NAMES,
  saveDraft, loadDraft, clearDraft, draftStatus,
  availableStandardSlots, addStandardSlot, addSlot, slotCountsAsCardio, cardioSlots, useStandardCardioTypes,
  SPORT_CHOICES, sportProblem, canAddWatchFields, addWatchFields, dailyTasks, sameContent,
} from "./core/editor.js";
import {
  FIRST_BASE, NO_CHECKS, familyId, blankProgramme, intakeStart, editDraft,
  setDailyChecks, readDailyChecks, dailyChecksEditable, dailyCheckProblems, usableChecks,
  setProgramText, readProgramText, programTabGenerated,
} from "./core/first-programme.js";
import { slotMetaFor, STANDARD_SLOTS } from "./core/program-schema.js";
import { collectLoggedIds } from "./core/validate-program.js";
import { CheckResult, publishedText, firstProgrammeNote } from "./check-result.jsx";
import { useIntakeGate, IntakeWarning, Answers, isSubmitted } from "./intake-coach.jsx";
import { THEME as T, FONT_DISPLAY, FONT_MONO } from "./config.jsx";

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1); // same default as the Publisher
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};

const EX_TEXT = [
  ["name", "Name"], ["presc", "Prescription"], ["detail", "Detail"], ["pattern", "Pattern"],
  ["video", "Video"], ["altName", "Alt name"], ["altVideo", "Alt video"], ["unit", "Unit"],
];
const EX_NUM = [["sets", "Sets"], ["pctMin", "% min"], ["pctMax", "% max"]];

function Field({ label, value, onChange, disabled, mono, narrow, full, invalid }) {
  // Local buffer: a required field may be empty for a moment while retyping,
  // which the edit model (correctly) refuses. The draft keeps its last valid
  // value; the parent blocks Check until the field is filled in again.
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) { setSeen(value); setText(value); }
  return (
    <label className={"block " + (narrow ? "w-20" : full ? "w-full" : "flex-1 min-w-[8rem]")}>
      <span style={{ color: T.textMuted }} className="text-[10px] block mb-0.5">{label}</span>
      <input
        type="text"
        value={text}
        disabled={disabled}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value); }}
        style={{ fontFamily: mono ? FONT_MONO : undefined, color: T.textPrimary, background: T.bg, borderColor: invalid ? T.warn : T.border }}
        className="w-full text-xs px-2 py-1 rounded-md border focus:outline-none focus-visible:ring-2"
      />
    </label>
  );
}

const BTN = "text-[11px] font-semibold px-2 py-1 rounded-md border focus:outline-none focus-visible:ring-2";

function Btn({ children, onClick, disabled, warn, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{ borderColor: warn ? T.warn : T.border, color: disabled ? T.textMuted : warn ? T.warn : T.textSecondary }}
      className={BTN}
    >
      {children}
    </button>
  );
}

function Select({ label, value, onChange, options, disabled, narrow }) {
  return (
    <label className={"block " + (narrow ? "w-28" : "flex-1 min-w-[8rem]")}>
      <span style={{ color: T.textMuted }} className="text-[10px] block mb-0.5">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{ color: T.textPrimary, background: T.bg, borderColor: T.border }}
        className="w-full text-xs px-2 py-1 rounded-md border focus:outline-none focus-visible:ring-2"
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/** One-line inline confirmation; nothing is removed until Confirm. */
function Confirm({ text, onYes, onNo }) {
  return (
    <p style={{ color: T.warn }} className="text-[11px] mt-1 flex flex-wrap items-center gap-2">
      <span>{text}</span>
      <Btn warn onClick={onYes}>Confirm</Btn>
      <Btn onClick={onNo}>Cancel</Btn>
    </p>
  );
}

/** Add existing (searchable picker over the client's catalogue) and Add new (name + type). */
function AddExercise({ cat, inBlock, onExisting, onNew }) {
  const [mode, setMode] = useState(null); // null | "existing" | "new"
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("exercise");
  const [unit, setUnit] = useState("");
  const matches = mode === "existing"
    ? cat.filter((e) => !inBlock.has(e.id) && (e.name || "").toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8)
    : [];
  const canAdd = name.trim() && slugify(name) && (type !== "number" || unit.trim());
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <Btn onClick={() => setMode(mode === "existing" ? null : "existing")}>Add existing</Btn>
        <Btn onClick={() => setMode(mode === "new" ? null : "new")}>Add new</Btn>
      </div>
      {mode === "existing" && (
        <div className="mt-1">
          <Field label="Search exercises this client has had" value={q} onChange={setQ} />
          {matches.length === 0 && <p style={{ color: T.textMuted }} className="text-[11px] mt-1">No matching exercise.</p>}
          {matches.map((e) => (
            <button
              type="button"
              key={e.id}
              onClick={() => { onExisting(e); setMode(null); setQ(""); }}
              style={{ color: T.textPrimary, borderColor: T.border }}
              className="block w-full text-left text-[11px] px-2 py-1 mt-1 rounded-md border focus:outline-none focus-visible:ring-2"
            >
              {e.name} <span style={{ color: T.textMuted, fontFamily: FONT_MONO }}>· {e.id}{e.type ? " · " + e.type : ""}</span>
            </button>
          ))}
        </div>
      )}
      {mode === "new" && (
        <div className="flex flex-wrap items-end gap-2 mt-1">
          <Field label="Name" value={name} onChange={setName} />
          <Select label="Type" narrow value={type} onChange={setType} options={[["exercise", "Exercise"], ["number", "Number"]]} />
          {type === "number" && <Field label="Unit" narrow value={unit} onChange={setUnit} />}
          <Btn
            disabled={!canAdd}
            onClick={() => { onNew({ name, type, unit }); setMode(null); setName(""); setUnit(""); setType("exercise"); }}
          >
            Add
          </Btn>
        </div>
      )}
    </div>
  );
}

function AddLabelled({ button, fieldLabel, shortLabel, onAdd }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [short, setShort] = useState("");
  if (!open) return <div className="mt-2"><Btn onClick={() => setOpen(true)}>{button}</Btn></div>;
  const close = () => { setOpen(false); setLabel(""); setShort(""); };
  return (
    <div className="flex flex-wrap items-end gap-2 mt-2">
      <Field label={fieldLabel} value={label} onChange={setLabel} />
      {shortLabel && <Field label={shortLabel} value={short} onChange={setShort} />}
      <Btn disabled={!label.trim() || !slugify(label)} onClick={() => { onAdd(label, short); close(); }}>Add</Btn>
      <Btn onClick={close}>Cancel</Btn>
    </div>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** "Add slot": the standard slots the programme does not have yet, plus a custom one (client-specific, like Tennis). */
function AddSlot({ available, onStandard, onCustom }) {
  const [pick, setPick] = useState("");
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [color, setColor] = useState("#8891A3");
  const reset = () => { setPick(""); setId(""); setLabel(""); setColor("#8891A3"); };
  const customOk = /^[a-z][a-z0-9-]{0,31}$/.test(id) && label.trim() && HEX.test(color);
  return (
    <div data-part="add-slot" className="mt-4 pt-3" style={{ borderTop: `1px solid ${T.border}` }}>
      <Select
        label="Add slot"
        value={pick}
        onChange={(v) => { if (v && v !== "__custom") { onStandard(v); reset(); } else setPick(v); }}
        options={[["", "Choose a slot…"], ...available.map((s) => [s.id, s.label]), ["__custom", "Custom slot…"]]}
      />
      {pick === "__custom" && (
        <div className="flex flex-wrap items-end gap-2 mt-2">
          <Field label="Id (a–z, 0–9, -)" narrow mono value={id} onChange={(v) => setId(v.toLowerCase())} />
          <Field label="Label" value={label} onChange={setLabel} />
          <Field label="Colour (#rrggbb)" narrow mono value={color} onChange={setColor} invalid={!HEX.test(color)} />
          <Btn disabled={!customOk} onClick={() => { onCustom({ id, label, color }); reset(); }}>Add slot</Btn>
          <Btn onClick={reset}>Cancel</Btn>
        </div>
      )}
      <p style={{ color: T.textMuted }} className="text-[11px] mt-1">
        A slot is added to this programme only when you add it. A slot id is permanent: it cannot be renamed or removed.
      </p>
    </div>
  );
}

/** Multi-select of watch sports for a cardio type, plus a custom-code input that shows the validator's verdict. */
function SportPicker({ value, onChange }) {
  const [custom, setCustom] = useState("");
  const sports = Array.isArray(value) ? value : [];
  const toggle = (code) => onChange(sports.includes(code) ? sports.filter((x) => x !== code) : [...sports, code]);
  const extra = sports.filter((x) => !SPORT_CHOICES.includes(x));
  const code = custom.trim();
  const problem = sportProblem(code);
  return (
    <div className="min-w-0" data-part="sports">
      <p style={{ color: T.textMuted }} className="text-[11px] mb-0.5">Sports</p>
      <div className="flex flex-wrap gap-1">
        {[...SPORT_CHOICES, ...extra].map((c) => {
          const on = sports.includes(c);
          const unknown = !SPORT_CHOICES.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              title={unknown ? sportProblem(c).warning || sportProblem(c).error : undefined}
              onClick={() => toggle(c)}
              style={{
                background: on ? T.accent : T.card,
                color: on ? T.onAccent || "#fff" : T.textSecondary,
                border: `1px solid ${unknown ? T.warn : T.border}`,
                fontFamily: FONT_MONO,
              }}
              className="text-[10px] px-1.5 py-0.5 rounded"
            >
              {c}{unknown ? " ⚠" : ""}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-2 mt-1">
        <Field label="Custom code" mono value={custom} onChange={setCustom} invalid={Boolean(problem && problem.error)} />
        <Btn disabled={!code || Boolean(problem && problem.error) || sports.includes(code)} onClick={() => { onChange([...sports, code]); setCustom(""); }}>Add code</Btn>
      </div>
      {problem && (
        <p data-part="sport-problem" style={{ color: problem.error ? T.warn : T.textMuted }} className="text-[11px] mt-0.5">
          {problem.error ? "✕ " + problem.error : "⚠ " + problem.warning}
        </p>
      )}
    </div>
  );
}

const getStorage = () => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch (e) { return null; } };

/** Weekly schedule: Week A / Week B tabs and a Monday-first grid, one dropdown per slot per day. */
function ScheduleEditor({ draft, when, apply }) {
  const [week, setWeek] = useState("A");
  const slots = draft.slots || [];
  let auto = null;
  try { auto = weekFor(when); } catch (e) { /* date field is mid-edit */ }
  const other = week === "A" ? "B" : "A";
  const cellOptions = (slot, current) => {
    const opts = (draft.slotOptions && draft.slotOptions[slot]) || [];
    const live = opts.filter((o) => typeof o.value === "string").map((o) => [o.value, o.label]);
    const list = [["", "—"], ...live];
    if (current && !live.some(([k]) => k === current)) {
      const blk = draft.blocks && draft.blocks[slot] && draft.blocks[slot][current];
      list.push([current, `${(blk && blk.label) || current} (retired)`]);
    }
    return list;
  };
  return (
    <div style={{ borderColor: T.borderStrong }} className="rounded-lg border px-3 py-2 mt-4">
      <p style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">Weekly schedule</p>
      <div className="flex flex-wrap items-center gap-2 mt-1">
        {["A", "B"].map((w) => (
          <button
            type="button"
            key={w}
            onClick={() => setWeek(w)}
            style={{ borderColor: week === w ? T.textSecondary : T.border, color: week === w ? T.textPrimary : T.textMuted }}
            className={BTN}
          >
            Week {w}
          </button>
        ))}
        <Btn title={COPY_TITLE("A", "B")} onClick={() => apply((d) => copyWeek(d, "A", "B"))}>Make Week B same as A</Btn>
        <Btn title={COPY_TITLE("B", "A")} onClick={() => apply((d) => copyWeek(d, "B", "A"))}>Make Week A same as B</Btn>
      </div>
      <p style={{ color: T.textMuted }} className="text-[11px] mt-1">
        {auto ? `Week of ${when} is Week ${auto}.` : "Pick a valid effective date to see which week it falls in."} The client's own
        moved or cleared sessions still apply on top of this default week.
      </p>
      <div className="overflow-x-auto mt-2">
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(7, minmax(7.5rem, 1fr))", minWidth: "54rem" }}>
          {DOW_ORDER.map((dow) => {
            const day = (draft.schedule && draft.schedule[week] && draft.schedule[week][dow]) || {};
            return (
              <div key={dow} data-dow={dow}>
                <p style={{ color: T.textPrimary }} className="text-[11px] font-semibold">{DOW_NAMES[dow]}</p>
                {slots.map((slot) => {
                  const cur = day[slot] || "";
                  const retired = cur && !((draft.slotOptions && draft.slotOptions[slot]) || []).some((o) => o.value === cur);
                  return (
                    <label key={slot} className="block mt-1" style={{ opacity: retired ? 0.5 : 1 }}>
                      <span style={{ color: T.textMuted }} className="text-[10px] block">{slot}</span>
                      <select
                        value={cur}
                        onChange={(e) => apply((d) => setScheduleCell(d, week, dow, slot, e.target.value || null))}
                        style={{ color: T.textPrimary, background: T.bg, borderColor: T.border }}
                        className="w-full text-xs px-1 py-1 rounded-md border focus:outline-none focus-visible:ring-2"
                      >
                        {cellOptions(slot, cur).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </label>
                  );
                })}
                <div className="mt-1">
                  <Field label="Note" full value={day.note || ""} onChange={(v) => apply((d) => setDayNote(d, week, dow, v))} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p style={{ color: T.textMuted }} className="text-[10px] mt-1">Editing Week {week}; the other week is Week {other}.</p>
    </div>
  );
}

/* ------------------------------ R2: layout parts ---------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
function mondayOf(d) {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

// Every section is a box: strong edge, 12 px radius, the darker panel colour.
const PANEL = { background: T.panel, border: `1px solid ${T.borderStrong}`, borderRadius: 12 };
const PANEL_CLASS = "px-2.5 py-2";

// The slot colour at `a` over the card colour, e.g. 8 % for a movable card.
function tint(color, a = 0.08) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(color));
  if (!m) return T.card;
  const bg = /^#([0-9a-f]{6})$/i.exec(T.card)[1];
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  const mix = [0, 2, 4].map((i) => Math.round(ch(m[1], i) * a + ch(bg, i) * (1 - a)));
  return `rgb(${mix.join(",")})`;
}

// Movable card: strong edge, 3 px slot-colour bar, slot tint. Selected = amber
// edge, changed in the draft = teal edge (A3). The hover edge is the slot
// colour, so the edge colour goes through a variable rather than inline
// `borderColor`, which a hover class could not beat.
const cardStyle = (color, selected, changed) => ({
  background: tint(color),
  "--slot": color,
  "--edge": selected ? T.accent : changed ? T.accentAlt : T.borderStrong,
  borderLeft: `3px solid ${color}`,
});
const CARD_CLASS =
  "border [border-color:var(--edge)] hover:[border-color:var(--slot)] hover:-translate-y-px transition-transform cursor-grab";
const SELECTED_HOVER = "hover:[border-color:var(--edge)]";

// A block differs from the version being edited (new, or any field changed).
// A first programme has no such version (`baseDef` null): nothing is marked.
const blockChanged = (baseDef, draft, slot, key) => {
  if (!baseDef) return false;
  const at = (d) => d && d.blocks && d.blocks[slot] && d.blocks[slot][key];
  return JSON.stringify(at(baseDef) || null) !== JSON.stringify(at(draft) || null);
};
const cellChanged = (baseDef, draft, week, dow, slot) => {
  if (!baseDef) return false;
  const at = (d) => (d && d.schedule && d.schedule[week] && d.schedule[week][dow] && d.schedule[week][dow][slot]) || null;
  return at(baseDef) !== at(draft);
};

const COPY_TITLE = (from, to) => `Copies every day of Week ${from} onto Week ${to}. Week ${to}'s current days are replaced.`;

/** One meta line for a library card. */
function blockMeta(slot, b) {
  if (!slotCountsAsCardio(slot)) return `${b.exercises.length} exercise${b.exercises.length === 1 ? "" : "s"}`;
  const c = b.cardio || {};
  const parts = [];
  if (c.durationMin !== undefined && c.durationMin !== "") parts.push(`${c.durationMin} min`);
  if (c.zoneAvg) parts.push(c.zoneAvg);
  return parts.length ? parts.join(" · ") : "no target";
}

function Library({ ed, sel, onSelect, onDragStart, onDragEnd }) {
  const { draft, tree, apply, baseDef } = ed;
  return (
    <div data-part="library" style={PANEL} className={"min-w-0 " + PANEL_CLASS}>
      <p style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">Session library</p>
      {tree.map(({ slot, blocks }) => {
        const meta = slotMetaFor(draft, slot);
        const live = blocks.filter((b) => !b.retired);
        const retired = blocks.filter((b) => b.retired);
        return (
          <div key={slot} className="mt-3">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" style={{ background: meta.color }} className="inline-block w-1 h-4 rounded-sm" />
              <p style={{ color: meta.color }} className="text-xs font-semibold">{meta.label}</p>
            </div>
            {live.map((b) => {
              const selected = sel && sel.slot === slot && sel.key === b.key;
              const name = b.optionLabel || b.key;
              return (
                <div
                  key={b.key}
                  data-card="library"
                  draggable
                  title={`${name} · ${b.label} · ${blockMeta(slot, b)}`}
                  onDragStart={(e) => onDragStart(e, { kind: "lib", slot, key: b.key })}
                  onDragEnd={onDragEnd}
                  onClick={() => onSelect({ slot, key: b.key })}
                  style={cardStyle(meta.color, selected, blockChanged(baseDef, draft, slot, b.key))}
                  className={"rounded-lg px-2.5 py-1.5 mt-1.5 " + CARD_CLASS + (selected ? " " + SELECTED_HOVER : "")}
                >
                  <p style={{ color: T.textPrimary }} className="text-xs font-semibold truncate">{name}</p>
                  <p style={{ color: T.textSecondary }} className="text-[11px] truncate">{b.label}</p>
                  <p style={{ color: T.textMuted, fontFamily: FONT_MONO }} className="text-[10px] truncate">{blockMeta(slot, b)}</p>
                </div>
              );
            })}
            {retired.length > 0 && (
              <details className="mt-1.5">
                <summary style={{ color: T.textMuted }} className="text-[11px] cursor-pointer">Retired ({retired.length})</summary>
                {retired.map((b) => (
                  <div
                    key={b.key}
                    style={{ background: T.card, border: `1px solid ${T.borderStrong}`, borderLeft: `3px solid ${meta.color}`, opacity: 0.6 }}
                    className="rounded-lg px-2.5 py-1.5 mt-1.5"
                  >
                    <p style={{ color: T.textPrimary }} className="text-xs truncate">{b.key} · retired</p>
                    <p style={{ color: T.textMuted }} className="text-[11px]">
                      {b.label} · {b.exercises.length} exercise{b.exercises.length === 1 ? "" : "s"}. Kept so history resolves.
                    </p>
                    <p className="mt-1"><Btn onClick={() => apply((d) => restoreBlock(d, slot, b.key))}>Restore</Btn></p>
                  </div>
                ))}
              </details>
            )}
            <AddLabelled
              button="+ Add block"
              fieldLabel="New block label"
              shortLabel="Short picker label (optional)"
              onAdd={(label, short) => apply((d) => addBlock(d, slot, label, short))}
            />
          </div>
        );
      })}
      <AddSlot
        available={availableStandardSlots(draft)}
        onStandard={(id) => apply((d) => addStandardSlot(d, id))}
        onCustom={(spec) => apply((d) => addSlot(d, spec))}
      />
    </div>
  );
}

/** The day note: italic text, click to edit. */
function NoteCell({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <input
        autoFocus
        type="text"
        defaultValue={value}
        aria-label="Day note"
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setEditing(false); }}
        style={{ color: T.textPrimary, background: T.bg, borderColor: T.border }}
        className="w-full text-[11px] px-1.5 py-1 rounded-md border focus:outline-none focus-visible:ring-2"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      style={{ color: value ? T.textSecondary : T.textMuted }}
      className="w-full text-left text-[11px] italic leading-snug focus:outline-none focus-visible:underline"
    >
      {value || "Add note"}
    </button>
  );
}

function WeekBoard({ ed, week, sel, onSelect, drag, onDragStart, onDragEnd }) {
  const { draft, apply, when, baseDef } = ed;
  const slots = draft.slots || [];
  const [over, setOver] = useState(null);
  let auto = null;
  try { auto = weekFor(when); } catch (e) { /* mid-edit */ }
  const eff = parseDay(when);
  const monday = eff ? mondayOf(eff) : null;
  // The tab of the effective date's week shows that week's dates; the other
  // tab shows the following week's.
  const dateOf = (dow) => {
    if (!monday) return null;
    const d = new Date(monday);
    d.setDate(d.getDate() + DOW_ORDER.indexOf(dow) + (auto && auto !== week ? 7 : 0));
    return d;
  };
  const drop = (e, dow) => {
    e.preventDefault();
    setOver(null);
    let p = drag;
    if (!p) { try { p = JSON.parse(e.dataTransfer.getData("text/plain")); } catch (err) { p = null; } }
    onDragEnd();
    if (!p) return;
    if (p.kind === "lib") apply((d) => setScheduleCell(d, week, dow, p.slot, p.key));
    else if (p.kind === "day") apply((d) => moveScheduleCell(d, week, p.from, dow, p.slot));
  };
  return (
    <div className="overflow-x-auto xl:overflow-visible">
      <div className="grid gap-2 min-w-[46rem] xl:min-w-0" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
        {DOW_ORDER.map((dow) => {
          const day = (draft.schedule && draft.schedule[week] && draft.schedule[week][dow]) || {};
          const date = dateOf(dow);
          const hot = over === dow && drag;
          return (
            <div
              key={dow}
              data-dow={dow}
              data-part="day"
              onDragOver={(e) => { e.preventDefault(); if (over !== dow) setOver(dow); }}
              onDragLeave={() => setOver((o) => (o === dow ? null : o))}
              onDrop={(e) => drop(e, dow)}
              style={{
                borderColor: hot ? T.accent : T.borderStrong,
                borderStyle: hot ? "dashed" : "solid",
                background: hot ? T.bg : T.panel,
              }}
              className="rounded-xl border px-1.5 py-2 min-h-[9rem] flex flex-col min-w-0"
            >
              <p style={{ color: T.textPrimary }} className="text-[11px] font-semibold truncate">
                {DOW_NAMES[dow]}
                {date && <span style={{ color: T.textMuted }} className="font-normal"> · {dayLabel(date)}</span>}
              </p>
              <div className="flex-1">
                {slots.map((slot) => {
                  const key = day[slot];
                  if (!key) return null;
                  const meta = slotMetaFor(draft, slot);
                  const opt = ((draft.slotOptions && draft.slotOptions[slot]) || []).find((o) => o && o.value === key);
                  const blk = draft.blocks && draft.blocks[slot] && draft.blocks[slot][key];
                  const selected = sel && sel.slot === slot && sel.key === key;
                  const label = opt ? opt.label : `${(blk && blk.label) || key} (retired)`;
                  const changed = blockChanged(baseDef, draft, slot, key) || cellChanged(baseDef, draft, week, dow, slot);
                  return (
                    <div
                      key={slot}
                      data-card="day"
                      title={`${label} · ${meta.label}`}
                      draggable
                      onDragStart={(e) => onDragStart(e, { kind: "day", week, from: dow, slot, key })}
                      onDragEnd={onDragEnd}
                      onClick={() => onSelect({ slot, key })}
                      style={{ ...cardStyle(meta.color, selected, changed), opacity: opt ? 1 : 0.6 }}
                      className={"rounded-md px-2 py-1 mt-1.5 " + CARD_CLASS + (selected ? " " + SELECTED_HOVER : "")}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <p style={{ color: T.textPrimary }} className="text-[11px] font-semibold leading-tight truncate min-w-0">
                          {label}
                        </p>
                        <button
                          type="button"
                          aria-label={`Remove ${slot} from ${DOW_NAMES[dow]}`}
                          onClick={(e) => { e.stopPropagation(); apply((d) => setScheduleCell(d, week, dow, slot, null)); }}
                          style={{ color: T.textMuted }}
                          className="shrink-0 text-xs leading-none px-0.5 focus:outline-none focus-visible:ring-2"
                        >
                          ×
                        </button>
                      </div>
                      <p style={{ color: meta.color }} className="text-[10px] truncate">{meta.label}</p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2">
                <NoteCell key={week + dow} value={day.note || ""} onChange={(v) => apply((d) => setDayNote(d, week, dow, v))} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The existing block editor, for the one selected block. */
function BlockEditor({ ed, slot, b, blocks }) {
  const { draft, apply, applyRequired, blanks, setBlanks, pending, setPending, cat, takenIds, versionDefs } = ed;
  const bk = slot + "/" + b.key;
  const liveCount = blocks.filter((x) => !x.retired).length;
  const zones = (draft.hrZones || []).map((z) => [z.id, z.label || z.id]);
  const numberTasks = b.exercises.filter((e) => e.type === "number").map((e) => [e.id, e.name || e.id]);
  const cardioSel = (f) => {
    const cur = b.cardio[f] || "";
    const opts = [["", "—"], ...zones];
    if (cur && !zones.some(([id]) => id === cur)) opts.push([cur, cur + " (not in zones)"]);
    return opts;
  };
  const setCardio = (patch) => apply((d) => setBlockCardio(d, slot, b.key, patch));
  return (
    <div data-part="block" style={PANEL} className={"mt-4 " + PANEL_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <p style={{ color: T.textPrimary }} className="text-xs font-semibold">
          {slot} · {b.key}{b.retired ? " · retired (read-only)" : ""}
        </p>
        {b.retired ? (
          <Btn onClick={() => apply((d) => restoreBlock(d, slot, b.key))}>Restore</Btn>
        ) : (
          <Btn
            disabled={liveCount < 2}
            title={liveCount < 2 ? "The last block in a slot cannot be retired" : undefined}
            onClick={() => setPending("retire:" + bk)}
          >
            Retire
          </Btn>
        )}
      </div>
      {pending === "retire:" + bk && (
        <Confirm
          text={`Retire ${b.key}? It leaves the picker but stays in the programme; history is kept.`}
          onYes={() => apply((d) => retireBlock(d, slot, b.key))}
          onNo={() => setPending(null)}
        />
      )}
      {b.retired ? (
        <p style={{ color: T.textMuted }} className="text-[11px] mt-1">
          {b.label} · {b.exercises.length} exercise{b.exercises.length === 1 ? "" : "s"}. Kept so history resolves.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mt-1">
            <Field label="Label" value={b.label} invalid={Boolean(blanks[bk])} onChange={(v) => applyRequired(bk, v, (d) => setBlockField(d, slot, b.key, "label", v))} />
            <Field label="Subtitle" value={b.subtitle} onChange={(v) => apply((d) => setBlockField(d, slot, b.key, "subtitle", v))} />
            <Field label="Gentler note" value={b.gentlerNote} onChange={(v) => apply((d) => setBlockField(d, slot, b.key, "gentlerNote", v))} />
          </div>
          <div className="mt-1">
            <Field
              label="Short label in the client's picker"
              value={b.optionLabel}
              invalid={Boolean(blanks["opt:" + bk])}
              onChange={(v) => applyRequired("opt:" + bk, v, (d) => setOptionLabel(d, slot, b.key, v))}
            />
          </div>
          <label style={{ color: T.textSecondary }} className="text-[11px] flex items-center gap-1.5 mt-1">
            <input
              type="checkbox"
              checked={b.noGym}
              onChange={(e) => apply((d) => setBlockField(d, slot, b.key, "noGym", e.target.checked))}
            />
            No-gym block
          </label>
          {b.exercises.map((e, i) => (
            <div key={e.id} style={{ borderColor: T.border }} className="border-t mt-2 pt-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <p style={{ color: T.textMuted, fontFamily: FONT_MONO }} className="text-[10px]">
                  {e.id}{e.type ? " · " + e.type : ""}
                </p>
                <div className="flex gap-1">
                  <Btn disabled={i === 0} title="Move up" onClick={() => apply((d) => moveExercise(d, slot, b.key, e.id, -1))}>↑</Btn>
                  <Btn disabled={i === b.exercises.length - 1} title="Move down" onClick={() => apply((d) => moveExercise(d, slot, b.key, e.id, 1))}>↓</Btn>
                  <Btn onClick={() => setPending("rm:" + bk + "/" + e.id)}>Remove</Btn>
                </div>
              </div>
              {pending === "rm:" + bk + "/" + e.id && (
                <Confirm
                  text={`Remove ${e.name || e.id} from ${b.key}? Logged history for ${e.id} is kept.`}
                  onYes={() => {
                    setBlanks((bl) => { const n = { ...bl }; delete n[e.id]; return n; });
                    apply((d) => removeExercise(d, slot, b.key, e.id));
                  }}
                  onNo={() => setPending(null)}
                />
              )}
              <div className="flex flex-wrap gap-2">
                {EX_TEXT.map(([f, l]) => (
                  <Field
                    key={f}
                    label={l}
                    value={e[f]}
                    invalid={f === "name" && Boolean(blanks[e.id])}
                    onChange={(v) =>
                      f === "name"
                        ? applyRequired(e.id, v, (d) => setExerciseField(d, slot, b.key, e.id, f, v))
                        : apply((d) => setExerciseField(d, slot, b.key, e.id, f, v))
                    }
                  />
                ))}
                {EX_NUM.map(([f, l]) => (
                  <Field
                    key={f}
                    label={l}
                    narrow
                    mono
                    value={e[f]}
                    onChange={(v) => apply((d) => setExerciseField(d, slot, b.key, e.id, f, v))}
                  />
                ))}
              </div>
            </div>
          ))}
          <AddExercise
            cat={cat}
            inBlock={new Set(b.exercises.map((e) => e.id))}
            onExisting={(entry) => apply((d) => addExistingExercise(d, slot, b.key, entry))}
            onNew={(f) => apply((d) => addNewExercise(d, slot, b.key, f, takenIds()))}
          />
          {slotCountsAsCardio(slot) && (
            <div style={{ borderColor: T.border }} className="border-t mt-3 pt-2">
              <p style={{ color: T.textSecondary }} className="text-[11px] font-bold">Cardio target</p>
              {canAddWatchFields(slot, b.cardio) && (
                <p className="mt-1">
                  <Btn
                    title="Distance, duration, average and max heart rate, filled in from the watch or by hand"
                    onClick={() => apply((d) => addWatchFields(d, slot, b.key, versionDefs, takenIds()))}
                  >
                    Add watch fields
                  </Btn>
                </p>
              )}
              <div className="flex flex-wrap gap-2 mt-1">
                <Field label="Duration (min)" narrow mono value={b.cardio.durationMin === undefined ? "" : b.cardio.durationMin} onChange={(v) => setCardio({ durationMin: v })} />
                <Field label="Distance (km)" narrow mono value={b.cardio.distanceKm === undefined ? "" : b.cardio.distanceKm} onChange={(v) => setCardio({ distanceKm: v })} />
                <Select label="Avg zone" narrow disabled={!zones.length} value={b.cardio.zoneAvg || ""} onChange={(v) => setCardio({ zoneAvg: v })} options={cardioSel("zoneAvg")} />
                <Select label="Max zone" narrow disabled={!zones.length} value={b.cardio.zoneMax || ""} onChange={(v) => setCardio({ zoneMax: v })} options={cardioSel("zoneMax")} />
                <Field label="Pace (m:ss)" narrow mono value={b.cardio.pace || ""} onChange={(v) => setCardio({ pace: v })} />
                <Field label="Note" value={b.cardio.note || ""} onChange={(v) => setCardio({ note: v })} />
                <Select
                  label="Duration field"
                  value={b.cardio.durationTaskId || ""}
                  onChange={(v) => setCardio({ durationTaskId: v })}
                  options={[["", "—"], ...numberTasks, ...(b.cardio.durationTaskId && !numberTasks.some(([id]) => id === b.cardio.durationTaskId) ? [[b.cardio.durationTaskId, b.cardio.durationTaskId + " (not a number task)"]] : [])]}
                />
                <Select
                  label="Distance field"
                  value={b.cardio.distanceTaskId || ""}
                  onChange={(v) => setCardio({ distanceTaskId: v })}
                  options={[["", "—"], ...numberTasks, ...(b.cardio.distanceTaskId && !numberTasks.some(([id]) => id === b.cardio.distanceTaskId) ? [[b.cardio.distanceTaskId, b.cardio.distanceTaskId + " (not a number task)"]] : [])]}
                />
                <Select
                  label="Avg HR field"
                  value={b.cardio.hrAvgTaskId || ""}
                  onChange={(v) => setCardio({ hrAvgTaskId: v })}
                  options={[["", "—"], ...numberTasks, ...(b.cardio.hrAvgTaskId && !numberTasks.some(([id]) => id === b.cardio.hrAvgTaskId) ? [[b.cardio.hrAvgTaskId, b.cardio.hrAvgTaskId + " (not a number task)"]] : [])]}
                />
                <Select
                  label="Max HR field"
                  value={b.cardio.hrMaxTaskId || ""}
                  onChange={(v) => setCardio({ hrMaxTaskId: v })}
                  options={[["", "—"], ...numberTasks, ...(b.cardio.hrMaxTaskId && !numberTasks.some(([id]) => id === b.cardio.hrMaxTaskId) ? [[b.cardio.hrMaxTaskId, b.cardio.hrMaxTaskId + " (not a number task)"]] : [])]}
                />
              </div>
              {!zones.length && (
                <p style={{ color: T.textMuted }} className="text-[11px] mt-1">
                  Zones need a heart-rate zone table — add one under Heart-rate zones on the right.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <details data-part="section" style={PANEL} className="mt-3 px-2.5 py-2">
      <summary style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide cursor-pointer">{title}</summary>
      {children}
    </details>
  );
}

/* ---------------- Phase 4b: daily checks, Program tab, start panel ---------- */

const INPUT = { color: T.textPrimary, background: T.bg, borderColor: T.border };
const INPUT_CLASS = "text-xs px-2 py-1 rounded-md border focus:outline-none focus-visible:ring-2";

function Tick({ checked, onChange, children }) {
  return (
    <label style={{ color: T.textPrimary }} className="inline-flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ accentColor: T.accent }} />
      {children}
    </label>
  );
}

/** The boxes themselves, used by the start panel and the workspace. `hint` = the client's own words about a daily scale. */
function DailyCheckFields({ state, onChange, hint }) {
  const set = (patch) => onChange({ ...state, ...patch });
  const problems = Object.fromEntries(dailyCheckProblems(state));
  const box = (key, label) => <Tick checked={state[key]} onChange={(on) => set({ [key]: on })}>{label}</Tick>;
  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">{box("weight", "Weight")}{box("sleep", "Sleep")}</div>
      <div className="flex flex-wrap items-center gap-2">
        {box("steps", "Steps")}
        {state.steps && (
          <input
            type="text" inputMode="numeric" aria-label="Daily step target" placeholder="Daily target" value={state.stepsTarget}
            onChange={(e) => set({ stepsTarget: e.target.value })}
            style={{ ...INPUT, fontFamily: FONT_MONO, borderColor: problems.steps ? T.warn : T.border }} className={INPUT_CLASS + " w-28"}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {box("energy", "Energy (1–5)")}
        {box("pain", "Pain (1–5)")}
        {state.pain && (
          <input
            type="text" aria-label="Name of the pain scale" placeholder="Name the client sees" value={state.painName}
            onChange={(e) => set({ painName: e.target.value })}
            style={{ ...INPUT, borderColor: problems.pain ? T.warn : T.border }} className={INPUT_CLASS + " w-56"}
          />
        )}
      </div>
      {hint && (
        <p data-part="scale-hint" style={{ color: T.textSecondary }} className="text-[11px] whitespace-pre-wrap break-words">
          The client would like to follow daily: {hint}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {box("alcohol", "Alcohol")}
        {state.alcohol && (
          <label style={{ color: T.textMuted }} className="inline-flex items-center gap-1.5 text-[11px]">
            Chart line
            <select value={state.alcoholLine || ""} onChange={(e) => set({ alcoholLine: Number(e.target.value) || null })} style={INPUT} className={INPUT_CLASS}>
              <option value="">none</option>
              <option value="14">14 units (men)</option>
              <option value="7">7 units (women)</option>
            </select>
          </label>
        )}
      </div>
      <p style={{ color: T.textMuted }} className="text-[11px]">Notes is always included.</p>
      {Object.values(problems).map((text) => <p key={text} style={{ color: T.warn }} className="text-[11px]">✕ {text}</p>)}
    </div>
  );
}

function PanelTitle({ children }) {
  return <p style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">{children}</p>;
}

/**
 * Daily checks of the draft. What is typed stays here until it can be used: a
 * tick that is not filled in yet is left out of the draft and blocks Check.
 */
function DailyChecksPanel({ ed }) {
  const { draft, apply, setBlanks } = ed;
  const editable = useMemo(() => dailyChecksEditable(draft), [draft]);
  const saved = readDailyChecks(draft);
  const [state, setState] = useState(saved);
  if (editable && !sameContent(usableChecks(state), usableChecks(saved))) setState(saved); // the draft was replaced
  const change = (next) => {
    setState(next);
    setBlanks((b) => { const n = { ...b }; if (dailyCheckProblems(next).length) n.daily = true; else delete n.daily; return n; });
    apply((d) => setDailyChecks(d, usableChecks(next)));
  };
  return (
    <div data-part="daily-checks" style={PANEL} className={"mt-4 " + PANEL_CLASS}>
      <PanelTitle>Daily checks</PanelTitle>
      {editable
        ? <DailyCheckFields state={state} onChange={change} />
        : <p style={{ color: T.textMuted }} className="text-[11px] mt-1">Daily checks in this programme are edited by hand.</p>}
    </div>
  );
}

const asSaved = (text) => readProgramText(setProgramText({}, text));

/** The coach's own text on the Program tab; the rest of the tab is generated from the draft. */
function ProgramTextPanel({ ed }) {
  const { draft, apply } = ed;
  const generated = useMemo(() => programTabGenerated(draft), [draft]);
  const saved = readProgramText(draft);
  // The draft keeps whole paragraphs only; the box keeps what is being typed.
  const [text, setText] = useState(saved);
  if (generated && asSaved(text) !== saved) setText(saved);
  return (
    <div data-part="program-text" style={PANEL} className={"mt-4 " + PANEL_CLASS}>
      <PanelTitle>Program tab</PanelTitle>
      {generated ? (
        <>
          <label className="block mt-1">
            <span style={{ color: T.textSecondary }} className="text-[11px] block mb-1">Goals and limits (the client sees this)</span>
            <textarea
              rows={5} value={text}
              onChange={(e) => { const v = e.target.value; setText(v); apply((d) => setProgramText(d, v)); }}
              style={INPUT} className={"w-full leading-relaxed " + INPUT_CLASS}
            />
          </label>
          <p style={{ color: T.textSecondary }} className="text-[11px] mt-1">
            Write the injury limits that matter for training here: publishing deletes the intake answers.
          </p>
          <p style={{ color: T.textMuted }} className="text-[11px] mt-0.5">Saved only in this browser until you publish or discard.</p>
        </>
      ) : (
        <p style={{ color: T.textMuted }} className="text-[11px] mt-1">The Program tab in this programme is edited by hand.</p>
      )}
    </div>
  );
}

/** The client's answers next to the week, while there are any. Plain text only. */
function IntakeNotes({ intake }) {
  if (!isSubmitted(intake)) return null;
  const { days } = intakeStart(intake.answers, tomorrow());
  return (
    <div data-part="intake-notes" style={PANEL} className={"mb-3 " + PANEL_CLASS}>
      {days.length > 0 && (
        <p style={{ color: T.textPrimary }} className="text-xs mb-1">Can train: {days.map((d) => DOW_NAMES[d]).join(", ")}</p>
      )}
      <details>
        <summary style={{ color: T.textSecondary }} className="text-xs font-semibold cursor-pointer">Intake answers</summary>
        <Answers answers={intake.answers} />
      </details>
    </div>
  );
}

/** Shown for a client without any programme: what the first one starts from. */
function StartPanel({ intake, intakeError, onStart }) {
  const submitted = isSubmitted(intake);
  const [start] = useState(() => intakeStart(submitted ? intake.answers : null, tomorrow()));
  const [slots, setSlots] = useState(start.slots);
  const [checks, setChecks] = useState(start.checks || NO_CHECKS);
  const [when, setWhen] = useState(start.when);
  const blocked = !slots.length || dailyCheckProblems(checks).length > 0;
  return (
    <div data-part="start" className="mt-2 max-w-2xl">
      {!submitted && (
        <p style={{ color: intakeError ? T.warn : T.textSecondary }} className="text-xs">
          {intakeError
            ? `Could not load the intake: ${intakeError}. Nothing is ticked from it.`
            : "There are no intake answers, so nothing is ticked."}
        </p>
      )}
      <div data-part="start-slots" style={PANEL} className={"mt-2 " + PANEL_CLASS}>
        <PanelTitle>Session types</PanelTitle>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-1.5">
          {STANDARD_SLOTS.map((s) => (
            <Tick key={s.id} checked={slots.includes(s.id)} onChange={(on) => setSlots(on ? [...slots, s.id] : slots.filter((x) => x !== s.id))}>
              {s.label}
            </Tick>
          ))}
        </div>
        {start.otherSport && (
          <p style={{ color: T.textSecondary }} className="text-[11px] mt-2 break-words">
            Also asked for: {start.otherSport}. Add it as a custom slot in the editor.
          </p>
        )}
      </div>
      <div data-part="start-checks" style={PANEL} className={"mt-3 " + PANEL_CLASS}>
        <PanelTitle>Daily checks</PanelTitle>
        <DailyCheckFields state={checks} onChange={setChecks} hint={start.dailyScale} />
        {start.wantsNutrition && (
          <p style={{ color: T.textSecondary }} className="text-[11px] mt-1.5">Nutrition targets are not available here yet.</p>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3 mt-3">
        <label className="block">
          <span style={{ color: T.textSecondary }} className="text-[11px] block mb-1">Effective from</span>
          <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} style={{ ...INPUT, fontFamily: FONT_MONO }} className={INPUT_CLASS} />
        </label>
        <button
          type="button"
          disabled={blocked}
          onClick={() => onStart({ slots, checks, when })}
          style={{ background: T.accent, color: T.onAccent, opacity: blocked ? 0.5 : 1 }}
          className="text-xs font-semibold px-4 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2"
        >
          Start
        </button>
        {!slots.length && <p style={{ color: T.textMuted }} className="text-[11px] pb-1.5">Tick at least one session type.</p>}
      </div>
    </div>
  );
}

function PublishPanel({ ed }) {
  const { blanks, draft, apply, when, setWhen, changes, hasBlank, runCheck, result, busy, doPublish, published, notice, gate } = ed;
  let auto = null;
  try { auto = weekFor(when); } catch (e) { /* mid-edit */ }
  return (
    <div data-part="publish" style={PANEL} className={"min-w-0 self-start " + PANEL_CLASS}>
      <label style={{ color: T.textSecondary }} className="text-[11px] block mb-1">Effective from</label>
      <input
        type="date"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
        style={{ fontFamily: FONT_MONO, color: T.textPrimary, background: T.bg, borderColor: T.border }}
        className="w-full min-w-0 text-xs px-2 py-1.5 rounded-lg border focus:outline-none focus-visible:ring-2"
      />
      <p style={{ color: T.textMuted }} className="text-[11px] mt-1">
        {auto ? `Falls in Week ${auto}.` : "Pick a valid effective date to see which week it falls in."}
      </p>

      <div style={{ borderColor: T.borderStrong }} className="rounded-lg border px-2 py-2 mt-3">
        <p style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">
          Changes{changes.length ? ` · ${changes.length}` : ""}
        </p>
        {changes.length === 0 ? (
          <p style={{ color: T.textMuted }} className="text-[11px] mt-1">No changes</p>
        ) : (
          <ul style={{ color: T.textPrimary }} className="text-[11px] mt-1 leading-relaxed list-disc pl-3 break-words">
            {changes.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        )}
      </div>

      <IntakeWarning gate={gate} />

      <div className="flex flex-col gap-2 mt-2">
        <button
          onClick={runCheck}
          disabled={hasBlank || changes.length === 0}
          style={{ borderColor: T.border, color: hasBlank || changes.length === 0 ? T.textMuted : T.textPrimary }}
          className="w-full text-xs font-semibold px-3 py-1.5 rounded-lg border focus:outline-none focus-visible:ring-2"
        >
          Check
        </button>
        {result && result.ok && (
          <button
            onClick={doPublish}
            disabled={busy || gate.blocked}
            style={{ background: T.good, color: T.onAccent, opacity: gate.blocked ? 0.5 : 1 }}
            className="w-full text-xs font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2"
          >
            {busy ? "Publishing…" : "Publish"}
          </button>
        )}
      </div>

      {Object.keys(blanks).some((k) => k !== "daily") && (
        <p style={{ color: T.warn }} className="text-[11px] mt-2">
          ✕ A block label or exercise name is empty. Fill it in to check.
        </p>
      )}
      {blanks.daily && (
        <p style={{ color: T.warn }} className="text-[11px] mt-2">✕ A daily check is ticked but not filled in.</p>
      )}

      {notice && <p style={{ color: T.warn }} className="text-[11px] mt-2">✕ {notice}</p>}

      <CheckResult result={result} when={when} />

      {published && (
        <p style={{ color: published.ok ? T.good : T.warn }} className="text-[11px] mt-3 leading-relaxed">
          {publishedText(published)}
        </p>
      )}

      <Section title="Heart-rate zones">
        <p style={{ color: T.textMuted }} className="text-[11px] mt-0.5">% of max HR; one table per client. Zone ids are permanent once used.</p>
        {draft.hrZonesSource === "garmin" && (
          <p style={{ color: T.textSecondary }} className="text-[11px] mt-1">
            This client's bpm limits come from Garmin and follow it by themselves. The percentages below are not used; keep the ids Z1 to Z5.
          </p>
        )}
        {(draft.hrZones || []).map((z, i) => {
          const upd = (patch) => apply((d) => setHrZones(d, d.hrZones.map((x, j) => (j === i ? { ...x, ...patch } : x))));
          return (
            <div key={i} className="flex flex-wrap items-end gap-2 mt-1">
              <Field label="Id" narrow mono value={z.id} onChange={(v) => upd({ id: v })} />
              <Field label="Label" value={z.label} onChange={(v) => upd({ label: v })} />
              <Field label="% min" narrow mono value={String(z.pctMin)} onChange={(v) => upd({ pctMin: v })} />
              <Field label="% max" narrow mono value={String(z.pctMax)} onChange={(v) => upd({ pctMax: v })} />
              <Btn onClick={() => apply((d) => setHrZones(d, d.hrZones.filter((_, j) => j !== i)))}>Remove</Btn>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2 mt-2">
          <Btn onClick={() => apply((d) => setHrZones(d, [...(d.hrZones || []), { id: "Z" + ((d.hrZones || []).length + 1), label: "New zone", pctMin: 50, pctMax: 60 }]))}>Add zone</Btn>
          <Btn onClick={() => apply((d) => setHrZones(d, standardHrZones()))}>Use standard PK1/PK2/VK</Btn>
        </div>
      </Section>

      <Section title="Cardio types">
        <p style={{ color: T.textMuted }} className="text-[11px] mt-0.5">
          The list for extra cardio. Sports are the codes a watch reports; a slot means a workout of that sport satisfies the planned slot.
          Only cardio slots can be linked: strength and yoga are never cardio.
        </p>
        {(draft.cardioTypes || []).map((t, i) => {
          const upd = (patch) => apply((d) => setCardioTypes(d, d.cardioTypes.map((x, j) => (j === i ? { ...x, ...patch } : x))));
          return (
            <div key={t.id + i} className="flex flex-wrap items-end gap-2 mt-1">
              <p style={{ color: T.textMuted, fontFamily: FONT_MONO }} className="text-[10px] w-16 pb-1.5">{t.id}</p>
              <Field label="Label" value={t.label || ""} onChange={(v) => upd({ label: v })} />
              <SportPicker value={t.sports} onChange={(sports) => upd({ sports })} />
              <Select
                label="Slot"
                narrow
                value={t.slot || ""}
                onChange={(v) => upd({ slot: v })}
                options={[
                  ["", "— extras only"],
                  ...cardioSlots(draft).map((sl) => [sl, sl]),
                  // A link to a non-cardio slot is kept visible rather than silently dropped.
                  ...(t.slot && !slotCountsAsCardio(t.slot) ? [[t.slot, t.slot + " (not cardio)"]] : []),
                ]}
              />
              <Btn onClick={() => apply((d) => setCardioTypes(d, d.cardioTypes.filter((_, j) => j !== i)))}>Remove</Btn>
            </div>
          );
        })}
        <div className="mt-2">
          <Btn onClick={() => apply((d) => useStandardCardioTypes(d))}>Use standard cardio types</Btn>
        </div>
        <AddLabelled
          button="Add cardio type"
          fieldLabel="New type label"
          onAdd={(label) =>
            apply((d) => {
              const ids = new Set((d.cardioTypes || []).map((t) => t.id));
              ids.add("other"); // reserved
              const base = slugify(label);
              let id = base, n = 1;
              while (ids.has(id)) id = base + "-" + ++n;
              return setCardioTypes(d, [...(d.cardioTypes || []), { id, label, sports: [] }]);
            })
          }
        />
      </Section>
    </div>
  );
}

function Workspace({ ed }) {
  const { draft, tree, when, apply, current, changes, savedAt, defaultView, defaultSelected } = ed;
  let auto = null;
  try { auto = weekFor(when); } catch (e) { /* mid-edit */ }
  const [week, setWeek] = useState(auto || "A");
  const [view, setView] = useState(defaultView === "table" ? "table" : "board");
  const [selRaw, setSel] = useState(() => {
    const [slot, key] = String(defaultSelected || "").split("/");
    return slot && key ? { slot, key } : null;
  });
  const [drag, setDrag] = useState(null);

  // Nothing (valid) selected → the first block of the first slot.
  const find = (s) => {
    const g = s && tree.find((t) => t.slot === s.slot);
    return g && g.blocks.find((b) => b.key === s.key) ? s : null;
  };
  const first = tree.length && tree[0].blocks.length
    ? { slot: tree[0].slot, key: (tree[0].blocks.find((b) => !b.retired) || tree[0].blocks[0]).key }
    : null;
  const sel = find(selRaw) || first;
  const selGroup = sel && tree.find((t) => t.slot === sel.slot);
  const selBlock = selGroup && selGroup.blocks.find((b) => b.key === sel.key);

  const onDragStart = (e, payload) => {
    setDrag(payload);
    try { e.dataTransfer.setData("text/plain", JSON.stringify(payload)); e.dataTransfer.effectAllowed = "copyMove"; } catch (err) { /* not a real drag */ }
  };
  const onDragEnd = () => setDrag(null);

  const effWeekLabel = (w) => {
    const eff = parseDay(when);
    if (!eff || auto !== w) return `Week ${w}`;
    return `Week ${w} · ${dayLabel(mondayOf(eff))}`;
  };
  const hh = (n) => String(n).padStart(2, "0");

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <p style={{ color: T.textPrimary }} className="text-xs font-semibold">
          {current.baseName}
          <span style={{ color: T.textMuted, fontFamily: FONT_MONO }} className="font-normal ml-2">
            {changes.length === 0 ? "no changes" : `draft · saved ${savedAt ? hh(savedAt.getHours()) + ":" + hh(savedAt.getMinutes()) : "—"}`}
          </span>
        </p>
        <span className="flex-1" />
        {["A", "B"].map((w) => (
          <button
            type="button"
            key={w}
            onClick={() => setWeek(w)}
            style={{ borderColor: week === w ? T.textSecondary : T.border, color: week === w ? T.textPrimary : T.textMuted }}
            className={BTN}
          >
            {effWeekLabel(w)}
          </button>
        ))}
        <Btn title={COPY_TITLE("A", "B")} onClick={() => apply((d) => copyWeek(d, "A", "B"))}>Make Week B same as A</Btn>
        <Btn title={COPY_TITLE("B", "A")} onClick={() => apply((d) => copyWeek(d, "B", "A"))}>Make Week A same as B</Btn>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[200px_minmax(0,1fr)_170px]">
        <Library ed={ed} sel={sel} onSelect={setSel} onDragStart={onDragStart} onDragEnd={onDragEnd} />

        <div className="min-w-0">
          <IntakeNotes intake={ed.intake} />
          <div data-part="board" style={PANEL} className={PANEL_CLASS}>
            <div className="flex items-center gap-2 mb-2">
              <p style={{ color: T.textSecondary }} className="text-[11px] font-bold uppercase tracking-wide">Week board</p>
              <span className="flex-1" />
              <Btn onClick={() => setView(view === "board" ? "table" : "board")}>{view === "board" ? "Table" : "Board"}</Btn>
            </div>
            {view === "board" ? (
              <>
                <WeekBoard ed={ed} week={week} sel={sel} onSelect={setSel} drag={drag} onDragStart={onDragStart} onDragEnd={onDragEnd} />
                <p style={{ color: T.textMuted }} className="text-[10px] mt-2">
                  Drag a library card onto a day to place it, or a day card to another day to move it (a full slot swaps). × removes.
                  Use Table for keyboard editing. The client's own moved or cleared sessions still apply on top of this default week.
                </p>
              </>
            ) : (
              <ScheduleEditor draft={draft} when={when} apply={apply} />
            )}
          </div>
          {selBlock && <BlockEditor key={sel.slot + "/" + sel.key} ed={ed} slot={sel.slot} b={selBlock} blocks={selGroup.blocks} />}
          <DailyChecksPanel ed={ed} />
          <ProgramTextPanel ed={ed} />
        </div>

        <PublishPanel ed={ed} />
      </div>
    </div>
  );
}

/**
 * A client without any programme starts in StartPanel and then works in the same
 * Workspace; that draft has no version behind it (`first`, baseId FIRST_BASE).
 * Everyone else:
 *
 * Edit fields of the existing blocks and exercises of the version in force,
 * then hand the result to the same preflight() → insertProgramVersion() path
 * as the paste Publisher. Two-step by construction, as there: Publish does not
 * exist until a check has passed, and any edit discards the check.
 *
 * Retired blocks are shown greyed and read-only; history still resolves
 * against them.
 */
export function ProgrammeEditor({ person, programs, logRows, ownerId, onPublished, defaultOpen, defaultView, defaultSelected, intake, intakeError }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const gate = useIntakeGate(person, intake);
  const [session, setSession] = useState(null); // { draft, baseId, baseName, baseFrom, first?, startsLater? }
  const [picked, setPicked] = useState(null); // the effective date, once chosen
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(null);
  const [notice, setNotice] = useState(null); // an edit the model refused
  const [pending, setPending] = useState(null); // inline confirmation awaiting an answer
  const [savedAt, setSavedAt] = useState(null); // when the working draft was last written to storage
  const [showInfo, setShowInfo] = useState(false); // the long intro, behind the ⓘ toggle

  // Derived on open so a collapsed panel costs nothing, and so the render
  // harness (defaultOpen) sees the same content a click would produce.
  const current = open ? session || openDraft(programs, person.id, tomorrow()) : null;
  const draft = current && current.draft;
  const first = Boolean(current && current.first);
  // For a version that has not started, its own date: the one a correction needs.
  const when = picked !== null ? picked : current && current.startsLater ? String(current.baseFrom) : tomorrow();
  const tree = useMemo(() => (draft ? listEditable(draft) : []), [draft]);
  const cat = useMemo(() => (open ? catalogue(programs, person.id) : []), [open, programs, person.id]);
  const takenIds = () => new Set([
    ...takenExerciseIds(programs, person.id, collectLoggedIds((logRows || []).map((r) => r && r.payload))),
    ...dailyTasks(draft).map((t) => t.id),
  ]);
  const versionDefs = (programs || []).filter((r) => r.assigned_to === person.id && r.definition).map((r) => r.definition);

  // A draft saved by an earlier visit (localStorage; Coach has its own origin).
  const [storageTick, setStorageTick] = useState(0);
  const [promptDone, setPromptDone] = useState(false);
  const savedNow = useMemo(() => (open ? loadDraft(getStorage(), person.id) : null), [open, person.id, storageTick]);
  const baseRow = current && draft && !first ? (programs || []).find((r) => r.id === current.baseId) : null;
  const baseDef = baseRow ? baseRow.definition : null;
  const changes = useMemo(() => (draft && (baseDef || first) ? diffDefinitions(baseDef, draft) : []), [draft, baseDef, first]);
  const promptSaved = open && !session && savedNow && current && (draft || first) && !promptDone;
  // Without any version, a draft made on one that has been deleted is a first draft again.
  const canResume = promptSaved && (first || draftStatus(savedNow, current.baseId) === "resume");
  const openFirst = (d) => setSession({ draft: d, baseId: FIRST_BASE, baseName: "First programme", baseFrom: null, first: true });
  const start = ({ slots, checks, when: from }) => {
    const id = familyId(person.name, programs);
    openFirst(setDailyChecks(blankProgramme({ id, clientName: person.name, slots }), checks));
    setPicked(from);
  };
  const resume = () => {
    if (first) openFirst(savedNow.draft);
    else setSession({ ...current, draft: savedNow.draft });
    if (savedNow.when && savedNow.when >= tomorrow()) setPicked(savedNow.when);
    setPromptDone(true);
  };

  useEffect(() => {
    if (!session || !session.draft) return;
    if (session.first) {
      saveDraft(getStorage(), person.id, FIRST_BASE, session.draft, undefined, when);
      setSavedAt(new Date());
      return;
    }
    const base = ((programs || []).find((r) => r.id === session.baseId) || {}).definition;
    if (!base) return;
    if (diffDefinitions(base, session.draft).length) {
      saveDraft(getStorage(), person.id, session.baseId, session.draft, undefined, session.startsLater ? when : undefined);
      setSavedAt(new Date());
    } else {
      clearDraft(getStorage(), person.id);
      setSavedAt(null);
    }
  }, [session, when]);

  const begin = () => {
    setSession(null);
    setPromptDone(false);
    setPicked(null);
    setResult(null);
    setPublished(null);
    setBlanks({});
    setNotice(null);
    setPending(null);
    setOpen(true);
  };

  const [blanks, setBlanks] = useState({}); // required fields currently empty

  const apply = (fn) => {
    setResult(null);
    setPublished(null);
    setPending(null);
    try {
      setSession({ ...current, draft: editDraft(current.draft, fn) });
      setNotice(null);
    } catch (e) {
      setNotice(e.message);
    }
  };
  // Required fields (block label, exercise name) go through here.
  const applyRequired = (key, v, fn) => {
    const empty = !v.trim();
    setResult(null);
    setPublished(null);
    setBlanks((b) => { const n = { ...b }; if (empty) n[key] = true; else delete n[key]; return n; });
    if (!empty) setSession({ ...current, draft: editDraft(current.draft, fn) });
  };
  const hasBlank = Object.keys(blanks).length > 0;

  const runCheck = useCallback(() => {
    setResult(
      preflight({ person, text: JSON.stringify(draft), effectiveFrom: when, existingRows: programs, logRows, ownerId })
    );
  }, [person, draft, when, programs, logRows, ownerId]);

  const doPublish = useCallback(async () => {
    if (!result || !result.ok || !result.row || gate.blocked) return;
    setBusy(true);
    const seen = await gate.check();
    if (!seen.ok) {
      setBusy(false);
      setPublished(seen);
      if (seen.changed && onPublished) onPublished(); // reload, so the answers show
      return;
    }
    const r = await insertProgramVersion(result.row);
    setBusy(false);
    setPublished({ ...r, first });
    if (r.ok) {
      clearDraft(getStorage(), person.id);
      setStorageTick((n) => n + 1);
      setResult(null);
      setSession(null);
      if (onPublished) onPublished();
    }
  }, [result, onPublished, person.id, gate.blocked, gate.seenAt, first]);

  if (!open) {
    return (
      <button
        onClick={begin}
        style={{ borderColor: T.border, color: T.textSecondary }}
        className="w-full mt-4 text-xs font-semibold py-2 rounded-lg border focus:outline-none focus-visible:ring-2"
      >
        Edit programme for {person.name}
      </button>
    );
  }

  const ed = {
    draft, tree, cat, when, apply, applyRequired, blanks, setBlanks, pending, setPending, notice, changes, hasBlank,
    runCheck, result, busy, doPublish, published, takenIds, current, savedAt, person, defaultView, defaultSelected, baseDef, gate, intake, versionDefs,
    setWhen: (v) => { setResult(null); setPublished(null); setPicked(v); },
  };

  return (
    <div style={{ background: T.card, borderColor: T.border }} className="rounded-2xl border px-3 py-2 mt-2">
      <div className="flex items-baseline justify-between gap-3">
        <p style={{ fontFamily: FONT_DISPLAY, color: T.textPrimary }} className="text-sm font-bold">
          {first ? `First programme for ${person.name}` : `Edit programme · ${person.name}`}
        </p>
        <button
          onClick={() => { setOpen(false); setSession(null); setResult(null); setBlanks({}); setNotice(null); setPending(null); }}
          style={{ color: T.textSecondary }}
          className="text-xs font-semibold focus:outline-none focus-visible:underline"
        >
          Close
        </button>
      </div>

      {!draft && !first ? (
        <p style={{ color: T.warn }} className="text-[11px] mt-2">{current.reason}</p>
      ) : (
        <>
          <p style={{ color: T.textMuted }} className="text-[11px] mt-0.5 leading-snug">
            {first ? (
              <strong style={{ color: T.textSecondary }}>{firstProgrammeNote(person.name)}</strong>
            ) : (
              <>
                Based on: {current.baseName} ({current.startsLater ? "Starts" : "in force from"} {String(current.baseFrom)}).{" "}
                <strong style={{ color: T.textSecondary }}>Publishing changes {person.name}'s app.</strong>
              </>
            )}{" "}
            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              aria-expanded={showInfo}
              aria-label="What can be edited here"
              title="What can be edited here"
              style={{ color: T.textSecondary }}
              className="font-semibold focus:outline-none focus-visible:underline"
            >
              ⓘ
            </button>
          </p>
          {showInfo && (
            <p style={{ color: T.textMuted }} className="text-[11px] mt-1 leading-relaxed">
              Edits the weekly schedule, blocks, exercises, cardio targets and heart-rate zones, and the daily checks and
              Program tab text when they were made here; testing and anything written by hand carry over unchanged.
              Exercise IDs cannot be changed, and history is kept when an exercise is removed or a block retired.
              {baseRow && canDeleteVersion(baseRow) && (
                <> This version has not started yet. To change it from the same date: edit here, delete the version in
                Versions, then come back and resume the draft.</>
              )}
            </p>
          )}

          {promptSaved ? (
            <div style={{ borderColor: T.warn }} className="rounded-lg border px-3 py-2 mt-3">
              {canResume ? (
                <>
                  <p style={{ color: T.textPrimary }} className="text-[11px]">
                    A saved draft from {String(savedNow.savedAt).slice(0, 16).replace("T", " ")} is available{first ? "" : " for this version"}.
                  </p>
                  <div className="flex gap-2 mt-2">
                    <Btn onClick={resume}>Resume draft</Btn>
                    <Btn warn onClick={() => { clearDraft(getStorage(), person.id); setStorageTick((n) => n + 1); setPromptDone(true); }}>Discard</Btn>
                  </div>
                </>
              ) : (
                <>
                  <p style={{ color: T.warn }} className="text-[11px]">
                    A saved draft exists, but it was made on a version that is no longer in force (someone published
                    meanwhile), so it cannot be resumed.
                  </p>
                  <div className="flex gap-2 mt-2">
                    <Btn warn onClick={() => { clearDraft(getStorage(), person.id); setStorageTick((n) => n + 1); setPromptDone(true); }}>Discard</Btn>
                  </div>
                </>
              )}
            </div>
          ) : draft ? (
            <Workspace ed={ed} />
          ) : published && published.ok ? (
            <p style={{ color: T.good }} className="text-[11px] mt-3">{publishedText(published)}</p>
          ) : (
            <StartPanel key={(intake && intake.submitted_at) || ""} intake={intake} intakeError={intakeError} onStart={start} />
          )}
        </>
      )}
    </div>
  );
}
