// Reference for src/core/break-rule.js (brief: briefs/break-rule.md).
// Pure: a rule from the programme + the day logs → the phase of one day.
// The cases John decided are in break-rule.cases.mjs; run that after any change.

const num = (d) => { const [y, m, x] = d.split("-").map(Number); return Date.UTC(y, m - 1, x) / 864e5; };
const str = (n) => new Date(n * 864e5).toISOString().slice(0, 10);

/** The day's score. A "yes" to the extra question at cautionAt or above counts as breakAt. */
export function scoreOf(rule, rec) {
  const v = rec && rec.scales && rec.scales[rule.scaleId];
  if (typeof v !== "number") return null;
  const yes = rule.flag && rec.choices && rec.choices[rule.flag.id] === "yes";
  return yes && v >= rule.cautionAt ? Math.max(v, rule.breakAt) : v;
}

/** The first step after a break: a set logged on one of the rule's own exercises (not a swap), or the button. */
export function firstStepDone(rule, rec, isRuleExercise) {
  if (!rec) return false;
  if (rule.test && rec.choices && rec.choices[rule.test.id]) return true;
  return Object.entries(rec.loads || {}).some(([k, sets]) =>
    !k.includes("::") && isRuleExercise(k) && Array.isArray(sets) && sets.some((s) => s && s.r != null));
}

/**
 * { phase, lastBreak, earliest, test } for `day`, from every log up to and
 * including it. phase:
 *   none     nothing is paused
 *   caution  a cautionAt score, until a score of releaseAt or lower
 *   break    a breakAt score, until minDays have passed since the LAST one AND
 *            the newest score is releaseAt or lower. No score releases nothing.
 *   ease     the break is over; the last slots wait for the first step and then
 *            a score of releaseAt or lower on a LATER day
 */
export function breakState(rule, log, day, isRuleExercise = () => false) {
  if (!rule) return { phase: "none", lastBreak: null, earliest: null, test: null };
  let phase = "none", last = null, lastBreak = null, test = null;
  const settle = (d) => {
    if (phase === "break" && last <= rule.releaseAt && num(d) - num(lastBreak) >= rule.minDays) { phase = "ease"; test = null; }
  };
  for (const d of Object.keys(log).filter((x) => x <= day).sort()) {
    settle(str(num(d) - 1));
    const s = scoreOf(rule, log[d]);
    if (s !== null) {
      last = s;
      if (s >= rule.breakAt) { phase = "break"; lastBreak = d; }
      else if (phase === "ease" && test && d > test && s <= rule.releaseAt) phase = "none";
      else if (phase === "none" && s >= rule.cautionAt) phase = "caution";
      else if (phase === "caution" && s <= rule.releaseAt) phase = "none";
    }
    settle(d);
    if (phase === "ease" && !test && firstStepDone(rule, log[d], isRuleExercise)) test = d;
  }
  settle(day);
  return { phase, lastBreak, earliest: phase === "break" ? str(num(lastBreak) + rule.minDays) : null, test };
}
