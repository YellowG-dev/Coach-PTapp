// Pure mapping helpers for nutrition-ingest. No network, no database.
// Payload: HC Webhook for Android, docs/webhook.md (read 1 Jan 2027).

type Obj = Record<string, unknown>;

/** Only MyFitnessPal counts. Another food app in Health Connect would double the day. */
export const SOURCE = "com.myfitnesspal.android";
const HOME_ZONE = "Europe/Helsinki";
const MEALS = ["breakfast", "lunch", "dinner", "snack"];
const MAX = { kcal: 20_000, grams: 3_000 }; // above this it is a fault, not a meal

export type Row = {
  record_id: string; day: string; meal: string;
  kcal: number | null; protein_g: number | null; fat_g: number | null; carbs_g: number | null;
  modified_at: string | null;
};

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** A number with two decimals, null when absent, undefined when it cannot be right. */
function amount(v: unknown, max: number): number | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) return undefined;
  return Math.round(v * 100) / 100;
}

function instant(v: unknown): Date | null {
  // An offset is required: without one the server would guess the time zone.
  if (typeof v !== "string" || !/(Z|[+-]\d{2}:?\d{2})$/.test(v)) return null;
  const d = new Date(v);
  return Number.isNaN(+d) ? null : d;
}

/**
 * The calendar day on the phone when the meal was logged. MyFitnessPal writes
 * 10:00-22:00 for every meal, so only the date means anything.
 */
function localDay(start: Date, offsetSeconds: unknown): string {
  if (typeof offsetSeconds === "number" && Math.abs(offsetSeconds) <= 18 * 3600) {
    return new Date(+start + offsetSeconds * 1000).toISOString().slice(0, 10);
  }
  return new Intl.DateTimeFormat("en-CA", { timeZone: HOME_ZONE }).format(start);
}

function toRow(r: unknown): Row | null {
  if (!isObj(r) || !isObj(r.metadata)) return null;
  const id = r.metadata.id;
  const start = instant(r.start_time);
  if (typeof id !== "string" || !id || id.length > 200 || !start) return null;
  const kcal = amount(r.calories, MAX.kcal);
  const protein_g = amount(r.protein_grams, MAX.grams);
  const fat_g = amount(r.fat_grams, MAX.grams);
  const carbs_g = amount(r.carbs_grams, MAX.grams);
  if (kcal === undefined || protein_g === undefined || fat_g === undefined || carbs_g === undefined) return null;
  const meal = typeof r.meal_type === "string" && MEALS.includes(r.meal_type) ? r.meal_type : "other";
  return {
    record_id: id, day: localDay(start, r.metadata.start_zone_offset_seconds), meal,
    kcal, protein_g, fat_g, carbs_g,
    modified_at: instant(r.metadata.last_modified_time)?.toISOString() ?? null,
  };
}

/**
 * `unreadable`: MyFitnessPal records that could not be used. They are counted and
 * reported, never guessed. `otherApps`: who else writes food to Health Connect.
 */
export function mapPayload(body: Obj) {
  const rows = new Map<string, Row>();
  const otherApps = new Set<string>();
  let unreadable = 0;
  for (const r of Array.isArray(body.nutrition) ? body.nutrition : []) {
    const origin = isObj(r) && isObj(r.metadata) ? r.metadata.data_origin : undefined;
    if (origin !== SOURCE) {
      // A daily or merged record has no origin: the app's setting must be "Full".
      otherApps.add(typeof origin === "string" ? origin.slice(0, 100) : "no source (set Nutrition to Full)");
      continue;
    }
    const row = toRow(r);
    if (!row) { unreadable++; continue; }
    // The same record twice in one message: keep the newest.
    const seen = rows.get(row.record_id);
    if (!seen || (row.modified_at ?? "") >= (seen.modified_at ?? "")) rows.set(row.record_id, row);
  }
  const deleted = (Array.isArray(body.deleted) ? body.deleted : [])
    .flatMap((d) => isObj(d) && d.type === "nutrition" && typeof d.id === "string" && d.id ? [d.id] : [])
    .filter((id) => !rows.has(id));
  return { rows: [...rows.values()], deleted: [...new Set(deleted)], unreadable, otherApps: [...otherApps] };
}
