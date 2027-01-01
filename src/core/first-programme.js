// The first programme for a new client (Step 10 Phase 4b), and the two parts of
// a definition the coach fills in with boxes instead of JSON: the daily checks
// and the generated Program tab. Pure functions over a definition, like
// editor.js: no React, no Supabase, and nothing mutates its input.
//
// Programmes written by hand also have daily checks and a Program tab. Those are
// never touched: dailyChecksEditable and programTabGenerated say whether what is
// there is exactly what these functions would have written.

import {
  addStandardSlot, useStandardCardioTypes, setHrZones, standardHrZones, cardioSlots,
  slugify, uniqueSlug, sameContent, readProgramText, GOALS_TITLE,
} from "./editor.js";
import { STANDARD_SLOTS, slotMetaFor } from "./program-schema.js";
import { cleanAnswers } from "./intake-questions.js";

export { readProgramText };

/** The `baseId` of a first draft. Brackets cannot occur in a row id, so it never collides. */
export const FIRST_BASE = "(first)";

/* ------------------------------ a new programme ----------------------------- */

/** The definition's permanent `id` for a client: "Päivi" → paivi, then paivi-2, … */
export function familyId(name, rows) {
  const taken = new Set((rows || []).map((r) => r && r.definition && r.definition.id).filter(Boolean));
  return uniqueSlug(slugify(name) || "client", taken);
}

const emptyWeek = () => Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((d) => [d, {}]));
const emptyTracking = () => ({ scales: [], numbers: [], rates: [] });

/** A programme with the chosen standard slots and nothing in the week yet. */
export function blankProgramme({ id, clientName, slots }) {
  let def = {
    schemaVersion: 2, id, clientName,
    slots: [], slotMeta: {}, slotOptions: {}, blocks: {},
    schedule: { A: emptyWeek(), B: emptyWeek() },
    restLabel: "Rest Day", daily: [], tracking: emptyTracking(),
  };
  STANDARD_SLOTS.filter((s) => slots.includes(s.id)).forEach((s) => { def = addStandardSlot(def, s.id); });
  if (cardioSlots(def).length) def = { ...setHrZones(useStandardCardioTypes(def), standardHrZones()), usesHeartRate: true };
  return refreshProgramTab(setDailyChecks(def, NO_CHECKS));
}

/** What the start panel takes from an intake. `otherSport` and `dailyScale` are the client's own words: shown, never copied. */
export function intakeStart(answers, tomorrow) {
  const a = cleanAnswers(answers);
  const types = a.types || [], track = a.track || [];
  const on = (id) => track.includes(id);
  return {
    slots: types.filter((t) => t !== "other"),
    otherSport: a.typesOther || null,
    checks: { ...NO_CHECKS, weight: on("weight"), sleep: on("sleep"), steps: on("steps"), alcohol: on("alcohol") },
    when: a.start && a.start >= tomorrow ? a.start : tomorrow,
    days: a.days || [],
    dailyScale: a.dailyScale || null,
    wantsNutrition: on("nutrition"),
  };
}

/** The blocks placed in a week, as "slot/key" → [slot, key]. */
const placedIn = (def, ...weeks) =>
  new Map(weeks.flatMap((w) => Object.values((def && def.schedule && def.schedule[w]) || {})).flatMap((day) =>
    Object.entries(day || {}).filter(([slot, key]) => slot !== "note" && typeof key === "string").map((x) => [x.join("/"), x])
  ));

const blockAt = (def, slot, key) => (def && def.blocks && def.blocks[slot] && def.blocks[slot][key]) || null;
const isEmpty = (block) => !(Array.isArray(block.exercises) && block.exercises.length);

/** What must be fixed before a client's FIRST programme may be published. */
export function firstProgrammeProblems(def) {
  const out = [];
  [["A", "B"], ["B", "A"]].forEach(([week, other]) => {
    if (!placedIn(def, week).size) out.push(`Week ${week} has no sessions. Use “Make Week ${week} same as ${other}”.`);
  });
  placedIn(def, "A", "B").forEach(([slot, key]) => {
    const block = blockAt(def, slot, key);
    if (block && isEmpty(block)) out.push(`${block.label} is in the week but has no exercises.`);
  });
  return out;
}

/** Worth a look, not blocking: a session the client can pick that has nothing in it. */
export function firstProgrammeWarnings(def) {
  const placed = placedIn(def, "A", "B");
  return ((def && Array.isArray(def.slots) && def.slots) || []).flatMap((slot) =>
    liveKeys(def, slot)
      .filter((key) => !placed.has(`${slot}/${key}`) && blockAt(def, slot, key) && isEmpty(blockAt(def, slot, key)))
      .map((key) => `${blockAt(def, slot, key).label} has no exercises. It is not in the week, but the client can pick it.`)
  );
}

/* -------------------------------- daily checks ------------------------------ */

/** The state of the daily checks box with nothing ticked. Notes is always included. */
export const NO_CHECKS = {
  weight: false, sleep: false, steps: false, stepsTarget: "", energy: false,
  pain: false, painName: "", alcohol: false, alcoholLine: null,
};

const ALCOHOL_LINES = {
  14: "14 units/wk — THL moderate-risk level for men",
  7: "7 units/wk — THL moderate-risk level for women",
};

const stepsOf = (s) => {
  const text = String(s.stepsTarget).trim();
  const n = /^\d+$/.test(text) ? Number(text) : 0;
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
};
const painOf = (s) => String(s.painName).trim();
const scale = (id, name, presc) => ({ id, name, type: "scale", presc, scale: [1, 2, 3, 4, 5] });
const chart = (id, label, unit) => ({ id, label, unit, chart: true, rolling: 7 });

// Ids are permanent and, except energy and pain, those of the live programmes.
// `task` and `track` get the box state; `track` is [list in tracking, entry].
const CHECKS = [
  { tick: "weight", id: "chk-weigh",
    task: () => ({ id: "chk-weigh", name: "Morning weigh-in", type: "number", unit: "kg", presc: "7-day rolling avg" }),
    track: () => ["numbers", chart("chk-weigh", "Bodyweight", "kg")] },
  { tick: "sleep", id: "chk-sleep",
    task: () => ({ id: "chk-sleep", name: "Sleep", type: "number", unit: "h", presc: "Hours slept last night" }),
    track: () => ["numbers", chart("chk-sleep", "Sleep", "h")] },
  { tick: "steps", id: "chk-walk",
    task: (s) => ({
      id: "chk-walk", name: `Walk ${String(stepsOf(s)).replace(/\B(?=(\d{3})+$)/g, ",")} steps`,
      presc: "Daily step target", auto: { source: "steps", min: stepsOf(s) },
    }),
    track: () => ["rates", { id: "chk-walk", label: "Step target", rolling: 7 }] },
  { tick: "energy", id: "chk-energy",
    task: () => scale("chk-energy", "Energy today", "1 = wiped out · 5 = great"),
    track: () => ["scales", { id: "chk-energy", label: "Energy", max: 5, chart: true, rolling: 7 }] },
  { tick: "pain", id: "chk-pain",
    task: (s) => scale("chk-pain", painOf(s), "1 = none · 5 = severe"),
    track: (s) => ["scales", { id: "chk-pain", label: painOf(s), max: 5, chart: true, rolling: 7 }] },
  { tick: "alcohol", id: "chk-alcohol", trackId: "chk-alc-units",
    task: () => ({
      id: "chk-alcohol", name: "Alcohol", type: "choice", presc: "1 unit = 1 beer · 12 cl wine · 4 cl spirits",
      countId: "chk-alc-units", countUnit: "units", countLabel: "How many?", zeroOption: "none",
      options: [
        { zero: true, label: "None", value: "none" }, { label: "Wine", value: "wine" },
        { label: "Beer", value: "beer" }, { label: "Other", value: "other" },
      ],
    }),
    track: (s) => ["numbers", {
      id: "chk-alc-units", label: "Alcohol", unit: "units", chart: true, rollingTotal: 7,
      ...(ALCOHOL_LINES[s.alcoholLine] ? { reference: Number(s.alcoholLine), referenceLabel: ALCOHOL_LINES[s.alcoholLine] } : {}),
    }] },
];
const NOTES = { id: "chk-notes", name: "Notes", type: "notes", presc: "Optional — how the day felt" };

/** What is ticked but not filled in, as [tick, text]. */
export function dailyCheckProblems(state) {
  const out = [];
  if (state.steps && stepsOf(state) === null) out.push(["steps", "Steps needs a daily target: a whole number, 1 or more."]);
  if (state.pain && !painOf(state)) out.push(["pain", "Pain needs a name."]);
  return out;
}

/** The state without what is not filled in yet, and without what belongs to an un-ticked check. */
export function usableChecks(state) {
  const s = { ...NO_CHECKS, ...state };
  dailyCheckProblems(s).forEach(([tick]) => { s[tick] = false; });
  return {
    ...s,
    stepsTarget: s.steps ? stepsOf(s) : NO_CHECKS.stepsTarget,
    painName: s.pain ? painOf(s) : NO_CHECKS.painName,
    alcoholLine: s.alcohol && ALCOHOL_LINES[s.alcoholLine] ? Number(s.alcoholLine) : null,
  };
}

/** Writes the daily check section and its `tracking` entries; nothing else is touched. */
export function setDailyChecks(def, state) {
  const problem = dailyCheckProblems({ ...NO_CHECKS, ...state })[0];
  if (problem) throw new Error(problem[1]);
  const s = usableChecks(state);
  const on = CHECKS.filter((c) => s[c.tick]);
  const section = { key: "check", cat: "check", title: "Daily Check", tasks: [...on.map((c) => c.task(s)), { ...NOTES }] };

  const daily = Array.isArray(def.daily) ? [...def.daily] : [];
  const at = daily.findIndex((x) => x && x.key === "check");
  daily.splice(at < 0 ? daily.length : at, at < 0 ? 0 : 1, section);

  const ours = new Set(CHECKS.map((c) => c.trackId || c.id));
  const tracking = { ...emptyTracking(), ...def.tracking };
  Object.keys(emptyTracking()).forEach((list) => {
    tracking[list] = [
      ...on.map((c) => c.track(s)).filter(([l]) => l === list).map(([, entry]) => entry),
      ...(tracking[list] || []).filter((t) => !ours.has(typeof t === "string" ? t : t && t.id)),
    ];
  });
  return { ...def, daily, tracking };
}

/** The box state that matches a definition. */
export function readDailyChecks(def) {
  const section = (Array.isArray(def && def.daily) ? def.daily : []).find((x) => x && x.key === "check");
  const task = (id) => ((section && section.tasks) || []).find((t) => t && t.id === id);
  const numbers = (def && def.tracking && def.tracking.numbers) || [];
  const alcohol = (Array.isArray(numbers) ? numbers : []).find((t) => t && t.id === "chk-alc-units");
  const out = { ...NO_CHECKS };
  CHECKS.forEach((c) => { out[c.tick] = Boolean(task(c.id)); });
  if (out.steps) out.stepsTarget = (task("chk-walk").auto || {}).min || "";
  if (out.pain) out.painName = task("chk-pain").name || "";
  if (out.alcohol && alcohol && ALCOHOL_LINES[alcohol.reference]) out.alcoholLine = alcohol.reference;
  return out;
}

/** Could the box have written exactly the daily checks and tracking that are there? If not, they were written by hand. */
export function dailyChecksEditable(def) {
  const state = readDailyChecks(def);
  if (dailyCheckProblems(state).length) return false;
  const written = setDailyChecks({ daily: [], tracking: emptyTracking() }, state);
  return sameContent([written.daily, written.tracking], [def.daily, def.tracking]);
}

/* --------------------------------- Program tab ------------------------------ */

// From slotOptions, whose order is kept by the database; the keys of `blocks` are not.
const liveKeys = (def, slot) =>
  ((def && def.slotOptions && def.slotOptions[slot]) || []).map((o) => o && o.value).filter((v) => typeof v === "string");

/** A week without its empty cells: a cleared day and a day never filled look the same to the client. */
const weekShown = (def, week) =>
  Object.fromEntries(Object.entries((def.schedule && def.schedule[week]) || {}).map(([dow, day]) =>
    [dow, Object.fromEntries(Object.entries(day || {}).filter(([, v]) => v !== null && v !== ""))]
  ));

/** Writes the whole Program tab from the definition, with `text` as the coach's own card. */
export function setProgramText(def, text) {
  const lines = String(text === null || text === undefined ? "" : text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const week = (w) => ({ type: "week", week: w });
  const heading = (w) => ({ type: "heading", text: `Week ${w}` });
  const oneWeek = sameContent(weekShown(def, "A"), weekShown(def, "B"));
  const cards = [{
    title: "The week", color: "accent", defaultOpen: true,
    body: oneWeek ? [week("A")] : [heading("A"), week("A"), heading("B"), week("B")],
  }];
  if (lines.length) {
    cards.unshift({ title: GOALS_TITLE, color: "accent", defaultOpen: true, body: lines.map((l) => ({ type: "paragraph", text: l })) });
  }
  (def.slots || []).forEach((slot) => {
    const keys = liveKeys(def, slot);
    if (!keys.some((k) => blockAt(def, slot, k) && !isEmpty(blockAt(def, slot, k)))) return;
    cards.push({
      title: slotMetaFor(def, slot).label, color: `cat:${slot}`,
      body: [{ type: "exercises", group: slot, keys, groupByBlock: true, excludeTyped: true }],
    });
  });
  return { ...def, programView: cards };
}

/** The Program tab written again from the definition as it is now, keeping the coach's text. */
export const refreshProgramTab = (def) => setProgramText(def, readProgramText(def));

/** Is the Program tab exactly the generated one? If not, it was written by hand. */
export const programTabGenerated = (def) => sameContent(refreshProgramTab(def).programView, def.programView);

/** One edit in the editor: a generated Program tab follows it, a hand-written one is left alone. */
export function editDraft(def, fn) {
  const out = fn(def);
  return programTabGenerated(def) ? refreshProgramTab(out) : out;
}
