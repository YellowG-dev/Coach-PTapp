// Pure mapping helpers for garmin-sync. No network, no database.
// Field names were observed in John's own responses on 27 Dec 2026.

type Obj = Record<string, unknown>;

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round = (v: number | null, d = 0) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/** "YYYY-MM-DD" plus n days, plain calendar arithmetic. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Inclusive windows of at most `size` days. */
export function windows(from: string, to: string, size: number): [string, string][] {
  const out: [string, string][] = [];
  for (let a = from; a <= to; a = addDays(a, size)) {
    const b = addDays(a, size - 1);
    out.push([a, b < to ? b : to]);
  }
  return out;
}

export const isRun = (sport: string | null) => !!sport && /(^|_)run(ning)?($|_)/.test(sport);

// Allow-list: coordinates, place names and the activity title (which usually
// contains the place) are never copied.
const RUNNING_KEYS = [
  "averageSpeed", "maxSpeed", "avgGradeAdjustedSpeed", "averageRunningCadenceInStepsPerMinute",
  "maxRunningCadenceInStepsPerMinute", "avgStrideLength", "avgVerticalOscillation", "avgVerticalRatio",
  "avgGroundContactTime", "avgPower", "maxPower", "normPower", "elevationGain", "elevationLoss",
  "fastestSplit_1000", "fastestSplit_1609", "fastestSplit_5000", "fastestSplit_10000",
  "lactateThresholdBpm", "lactateThresholdSpeed", "minTemperature", "maxTemperature",
];
const SET_KEYS = ["category", "subCategory", "sets", "reps", "volume", "duration", "maxWeight"];
const pick = (o: Obj, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => o[k] !== null && o[k] !== undefined).map((k) => [k, o[k]]));

export function mapActivity(userId: string, a: Obj) {
  const id = num(a.activityId);
  const gmt = typeof a.startTimeGMT === "string" ? a.startTimeGMT : "";
  const local = typeof a.startTimeLocal === "string" ? a.startTimeLocal : "";
  const started = new Date(gmt.slice(0, 19).replace(" ", "T") + "Z");
  if (!id || !/^\d{4}-\d{2}-\d{2}/.test(local) || Number.isNaN(+started)) return null;

  const sport = ((a.activityType as Obj | undefined)?.typeKey as string | undefined) ?? null;
  const run = isRun(sport);
  const secs = num(a.duration);
  const metres = num(a.distance);
  const sets = Array.isArray(a.summarizedExerciseSets) ? a.summarizedExerciseSets as Obj[] : [];
  const zone = (n: number) => round(num(a[`hrTimeInZone_${n}`]));

  return {
    user_id: userId,
    activity_id: id,
    day: local.slice(0, 10),
    started_at: started.toISOString(),
    sport,
    duration_minutes: secs === null ? null : round(secs / 60, 1),
    distance_km: metres ? round(metres / 1000, 2) : null, // 0 m means "no distance", e.g. strength
    hr_avg: round(num(a.averageHR)),
    hr_max: round(num(a.maxHR)),
    training_load: round(num(a.activityTrainingLoad), 1),
    aerobic_effect: round(num(a.aerobicTrainingEffect), 1),
    anaerobic_effect: round(num(a.anaerobicTrainingEffect), 1),
    effect_label: (a.trainingEffectLabel as string) ?? null,
    zone1_seconds: zone(1), zone2_seconds: zone(2), zone3_seconds: zone(3),
    zone4_seconds: zone(4), zone5_seconds: zone(5),
    vo2max: num(a.vO2MaxValue),
    running: run ? pick(a, RUNNING_KEYS) : null,
    strength_sets: sets.length ? sets.map((s) => pick(s, SET_KEYS)) : null,
    fetched_at: new Date().toISOString(),
  };
}

// Garmin sport names -> the codes the app already uses for Oura and Polar.
// Seen in John's own sessions, 1 Jul - 28 Dec 2026 (127 sessions), with what Oura
// called the same session. Other keys below them have not been seen yet; they are
// listed only where Garmin's name itself says which sport it is.
const APP_SPORT: Record<string, string> = {
  running: "running",                    // 6 seen, no Oura copy
  treadmill_running: "running",          // 7 seen, mostly inside a longer Oura gym session
  walking: "walking",                    // 15/15 Oura copies were walking
  strength_training: "strengthTraining", // 44/45
  tennis_v2: "tennis",                   // 14/14
  hiit: "HIIT",                          // 5/7
  stair_climbing: "stairExercise",       // 3/5, the others inside an Oura gym session
  floor_climbing: "stairExercise",       // 4/4
  yoga: "yoga",                          // 1/1
  indoor_climbing: "climbing",           // 1/1
  indoor_cycling: "cycling",             // 4 seen, all inside an Oura gym session
  indoor_cardio: "cardiovascularExercise", // 2 seen, no Oura copy
  // not seen yet
  trail_running: "running", track_running: "running", hiking: "hiking",
  cycling: "cycling", road_biking: "cycling", mountain_biking: "cycling", gravel_cycling: "cycling",
  lap_swimming: "swimming", open_water_swimming: "swimming",
  elliptical: "elliptical", indoor_rowing: "rowing", rowing: "rowing",
  cross_country_skiing_ws: "crossCountrySkiing", skate_skiing_ws: "crossCountrySkiing",
};

/** The app's sport code. An unknown name is stored as "garmin:<name>", never guessed. */
export const appSport = (key: string | null) => (key ? APP_SPORT[key] ?? `garmin:${key}` : null);

/** The wearable_workouts row for a session: only what the app shows and matches on. */
export function toWearable(r: NonNullable<ReturnType<typeof mapActivity>>) {
  return {
    user_id: r.user_id,
    vendor: "garmin",
    vendor_session_id: String(r.activity_id), // the link back to garmin_workouts.activity_id
    sport: appSport(r.sport),
    source: null, // like Polar: a session on the watch was started by the person
    started_at: r.started_at,
    day: r.day,
    duration_minutes: r.duration_minutes,
    distance_km: r.distance_km,
    hr_avg: r.hr_avg,
    hr_max: r.hr_max,
    raw: { garmin_sport: r.sport }, // everything else stays in garmin_workouts
    fetched_at: r.fetched_at,
  };
}

export function mapVo2max(userId: string, rows: unknown) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    const g = (r as Obj)?.generic as Obj | null | undefined;
    const value = num(g?.vo2MaxPreciseValue) ?? num(g?.vo2MaxValue);
    const day = g?.calendarDate;
    return value && typeof day === "string"
      ? [{ user_id: userId, day: day.slice(0, 10), value, fetched_at: new Date().toISOString() }]
      : [];
  });
}

/** Body Battery per day. Days without a reading are left out, never stored as 0. */
export function mapDays(userId: string, body: unknown) {
  const rows = (body as Obj | null)?.data;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    const b = (r as Obj)?.bodyBattery as Obj | null | undefined;
    const day = (r as Obj)?.calendarDate;
    const high = round(num(b?.maxValue));
    return high !== null && typeof day === "string"
      ? [{
        user_id: userId, day: day.slice(0, 10), battery_high: high, battery_low: round(num(b?.minValue)),
        battery_charged: round(num(b?.chargedValue)), battery_drained: round(num(b?.drainedValue)),
        fetched_at: new Date().toISOString(),
      }]
      : [];
  });
}

/** The zones in force now, or null when Garmin's answer is not five rising floors. */
export function mapZones(body: unknown) {
  if (!Array.isArray(body) || !body.length) return null;
  // One entry per sport that has its own zones; the general one applies to the rest.
  const z = (body.find((r) => (r as Obj)?.sport === "DEFAULT") ?? body[0]) as Obj;
  const f = [1, 2, 3, 4, 5].map((n) => round(num(z[`zone${n}Floor`])));
  if (f.some((v, i) => v === null || v <= 0 || (i > 0 && v <= f[i - 1]!))) return null;
  return {
    z1: f[0]!, z2: f[1]!, z3: f[2]!, z4: f[3]!, z5: f[4]!,
    max_hr: round(num(z.maxHeartRateUsed)), lthr: round(num(z.lactateThresholdHeartRateUsed)),
    method: (z.trainingMethod as string) ?? null,
  };
}

/* ------------------------------ run analysis ------------------------------ */

type Mesg = Record<string, unknown>;
type Point = { t: number; d: number; hr: number | null; cad: number | null; pw: number | null; alt: number | null };

/** Records as active-time points: time while the watch was paused is removed. */
function points(records: Mesg[], events: Mesg[]): Point[] {
  const pauses: [number, number][] = [];
  let stoppedAt: number | null = null;
  for (const e of events) {
    if (e.event !== "timer") continue;
    const t = +(e.timestamp as Date) / 1000;
    if (String(e.eventType).startsWith("stop")) stoppedAt ??= t;
    else if (e.eventType === "start" && stoppedAt !== null) { pauses.push([stoppedAt, t]); stoppedAt = null; }
  }
  const out: Point[] = [];
  let t0: number | null = null;
  for (const r of records) {
    const t = +(r.timestamp as Date) / 1000;
    const d = num(r.distance);
    if (!Number.isFinite(t) || d === null) continue;
    t0 ??= t;
    let paused = 0;
    for (const [a, b] of pauses) paused += Math.max(0, Math.min(t, b) - Math.max(t0, a));
    const cad = num(r.cadence);
    const p = {
      t: t - t0 - paused, d, hr: num(r.heartRate),
      cad: cad === null ? null : (cad + (num(r.fractionalCadence) ?? 0)) * 2, // file counts one foot
      pw: num(r.power), alt: num(r.enhancedAltitude) ?? num(r.altitude),
    };
    const prev = out[out.length - 1];
    if (prev && (p.t <= prev.t || p.d < prev.d)) continue;
    out.push(p);
  }
  return out;
}

/**
 * Climbs along the run, ignoring altitude changes smaller than `step` metres.
 * Each climb is returned with the distance it was gained over.
 */
function climbs(pts: Point[], step: number): { from: number; to: number; up: number }[] {
  const out: { from: number; to: number; up: number }[] = [];
  let ref: Point | null = null;
  for (const p of pts) {
    if (p.alt === null) continue;
    if (ref === null) { ref = p; continue; }
    const d = p.alt - ref.alt!;
    if (Math.abs(d) < step || d === 0) continue;
    if (d > 0) out.push({ from: ref.d, to: p.d, up: d });
    ref = p;
  }
  return out;
}

/**
 * The climbs that agree with Garmin's own total for the run. The watch's altitude
 * jitters by some decimetres, and adding up every rise counted 190 m on a run
 * that Garmin gives as 85 m (28 Dec 2026). How much is jitter differs per run, so
 * the step is the one whose sum comes closest to Garmin's total. Without a total
 * there is nothing to check against, and no climb is given.
 */
function trueClimbs(pts: Point[], total: number | null) {
  if (total === null || !pts.some((p) => p.alt !== null)) return null;
  let best: ReturnType<typeof climbs> = [], miss = Infinity;
  for (let step = 0; step <= 10; step += 0.1) {
    const c = climbs(pts, step);
    const off = Math.abs(c.reduce((a, x) => a + x.up, 0) - total);
    if (off < miss) { miss = off; best = c; }
  }
  // Not even close (over 15 % and 10 m): the file's altitude is not usable.
  return miss > Math.max(10, total * 0.15) ? null : best;
}

/** `totalAscent`: Garmin's elevation gain for the run in metres, or null. */
export function analyseRun(records: Mesg[], events: Mesg[], totalAscent: number | null = null) {
  const pts = points(records, events);
  if (pts.length < 10) return { km_splits: null, hr_drift_pct: null };

  // Per kilometre. A segment crossing a kilometre mark is divided in proportion.
  const make = () => ({ m: 0, s: 0, hr: [0, 0], cad: [0, 0], pw: [0, 0] });
  const kms: ReturnType<typeof make>[] = [];
  const base = pts[0].d;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dt = b.t - a.t, dd = b.d - a.d;
    let pos = a.d - base, left = dd;
    do {
      const k = Math.floor(pos / 1000 + 1e-9);
      const step = Math.min(left, (k + 1) * 1000 - pos);
      const share = dd > 0 ? step / dd : 1;
      const km = (kms[k] ??= make());
      km.m += step; km.s += dt * share;
      for (const f of ["hr", "cad", "pw"] as const) {
        if (b[f] !== null) { km[f][0] += b[f]! * dt * share; km[f][1] += dt * share; }
      }
      pos += step; left -= step;
    } while (left > 1e-6);
  }
  const avg = ([sum, w]: number[]) => (w > 0 ? Math.round(sum / w) : null);
  // Each climb belongs to the kilometres it was gained over, in proportion.
  const found = trueClimbs(pts, totalAscent);
  const ascent = (k: number) => found === null ? null : Math.round(found.reduce((sum, c) => {
    const from = c.from - base, len = Math.max(c.to - c.from, 1e-6);
    const part = Math.min(from + len, (k + 1) * 1000) - Math.max(from, k * 1000);
    return part > 0 ? sum + c.up * (part / len) : sum;
  }, 0));
  const km_splits = kms.flatMap((k, i) => k && k.m >= 50
    ? [{
      km: i + 1, metres: Math.round(k.m), seconds: Math.round(k.s),
      pace_s_per_km: Math.round((k.s / k.m) * 1000),
      hr: avg(k.hr), cadence: avg(k.cad), power: avg(k.pw), ascent_m: ascent(i),
    }]
    : []);

  // Heart rate drift: how much speed per heartbeat falls from first half to second.
  const total = pts[pts.length - 1].t;
  let hr_drift_pct: number | null = null;
  if (total >= 30 * 60) {
    const half = [{ m: 0, s: 0, b: 0, w: 0 }, { m: 0, s: 0, b: 0, w: 0 }];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], h = half[(a.t + b.t) / 2 < total / 2 ? 0 : 1];
      const dt = b.t - a.t;
      h.m += b.d - a.d; h.s += dt;
      if (b.hr) { h.b += b.hr * dt; h.w += dt; }
    }
    const ef = half.map((h) => (h.w > 0.8 * h.s && h.s > 0 ? (h.m / h.s) / (h.b / h.w) : null));
    if (ef[0] && ef[1]) hr_drift_pct = round(((ef[0] - ef[1]) / ef[0]) * 100, 1);
  }
  return { km_splits: km_splits.length ? km_splits : null, hr_drift_pct };
}
