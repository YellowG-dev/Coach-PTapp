// test-nutrition-ingest.mjs — the real nutrition-ingest source against a fake database.
//
//   node test-nutrition-ingest.mjs        # must end "ALL PASSED"
//
// All amounts are invented.
import fs from "node:fs";
const SRC = "supabase/functions/nutrition-ingest/";
fs.mkdirSync("t-food", { recursive: true });
process.on("exit", () => fs.rmSync("t-food", { recursive: true, force: true }));
fs.copyFileSync(SRC + "map.ts", "t-food/map.ts");
fs.writeFileSync("t-food/index.ts", fs.readFileSync(SRC + "index.ts", "utf8")
  .replace(/import \{ createClient \}.*\n/, "const createClient = globalThis.fakeClient;\n"));

const KEY = "only-for-this-test-0123456789abcdef";
const env = { NUTRITION_WEBHOOK_KEY: KEY, SUPABASE_URL: "http://x", SUPABASE_SERVICE_ROLE_KEY: "svc" };
let handler, consent = true, dbError = null, saves = [], asked = 0;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
globalThis.fakeClient = () => ({
  from() {
    const q = { select: () => q, eq: () => q, is: () => q, limit: async () => { asked++; return { data: consent ? [{ id: 1 }] : [], error: null }; } };
    return q;
  },
  async rpc(name, p) {
    asked++;
    if (name !== "save_nutrition_records") throw new Error(name);
    if (dbError) return { data: null, error: { message: dbError } };
    saves.push(p);
    return { data: { saved: p.p_records.length, deleted: p.p_deleted.length }, error: null };
  },
});
await import("./t-food/index.ts");

let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? "PASS " : "FAIL ") + n, c ? "" : JSON.stringify(x)); };
const post = async (body, { key = KEY, raw, method = "POST" } = {}) => {
  saves = []; asked = 0;
  const r = await handler(new Request("http://x/", { method, headers: key === null ? {} : { "x-nutrition-key": key }, body: method === "GET" ? undefined : raw ?? JSON.stringify(body) }));
  return { status: r.status, body: await r.json(), sent: saves[0], asked };
};
const MFP = "com.myfitnesspal.android";
const meal = (id, over = {}, meta = {}) => ({ calories: 410, protein_grams: 21.5, carbs_grams: 40.25, fat_grams: 12.75, sugar_grams: 5, meal_type: "breakfast",
  start_time: "2026-12-10T10:00:00+02:00", end_time: "2026-12-10T22:00:00+02:00", ...over,
  metadata: { data_origin: MFP, id, last_modified_time: "2026-12-10T19:30:00+02:00", start_zone_offset_seconds: 7200, ...meta } });
const msg = (o) => ({ timestamp: "2026-12-10T20:00:00+02:00", app_version: "1.9", timezone: "Europe/Helsinki", ...o });

let r = await post(msg({ nutrition: [meal("m1")] }));
const row = r.sent?.p_records[0];
ok("a meal is stored on its day", r.status === 200 && r.body.saved === 1 && r.body.days[0] === "2026-12-10", r);
ok("the four amounts and the meal, nothing else from the record", JSON.stringify(Object.entries(row).sort()) === JSON.stringify(Object.entries({ record_id: "m1", day: "2026-12-10", meal: "breakfast", kcal: 410, protein_g: 21.5, fat_g: 12.75, carbs_g: 40.25, modified_at: "2026-12-10T17:30:00.000Z" }).sort()), row);
ok("always the one account, never taken from the message", r.sent.p_user === "1da21dd7-5f90-423b-ba6c-bf8dc3dd8dee", r.sent);

for (const [n, o, s] of [["wrong key", { key: "x".repeat(35) }, 401], ["no key", { key: null }, 401], ["GET", { method: "GET" }, 405], ["broken JSON", { raw: "{x" }, 400], ["a list", { raw: "[]" }, 400]]) {
  r = await post(msg({ nutrition: [meal("m1")] }), o); ok(`${n} is refused and the database is not asked`, r.status === s && r.asked === 0, r);
}
env.NUTRITION_WEBHOOK_KEY = "short"; r = await post(msg({}), { key: "short" }); ok("a short server key is never accepted", r.status === 503, r);
delete env.NUTRITION_WEBHOOK_KEY; r = await post(msg({}), { key: "" }); ok("no server key: closed, also for an empty key", r.status === 503, r);
env.NUTRITION_WEBHOOK_KEY = KEY;

r = await post(msg({ test: true, nutrition: [meal("t")] })); ok("the phone app's Test button stores nothing", r.status === 200 && r.asked === 0, r);
r = await post(msg({ nutrition: [meal("g", {}, { data_origin: "com.example.food" }), meal("m2")] }));
ok("another app's food is ignored and named", r.sent.p_records.length === 1 && r.body.ignored_sources[0] === "com.example.food", r);
const merged = meal("d"); delete merged.metadata;
r = await post(msg({ nutrition: [merged] })); ok("a merged daily record is ignored, with a hint", r.asked === 0 && /Full/.test(r.body.ignored_sources[0]), r);

const dayOf = async (over, meta) => (await post(msg({ nutrition: [meal("z", over, meta)] }))).sent.p_records[0].day;
const noOffset = { start_zone_offset_seconds: undefined };
ok("times in UTC give the same day", await dayOf({ start_time: "2026-12-10T08:00:00Z" }) === "2026-12-10");
ok("no offset: the day in Helsinki, winter and summer", await dayOf({ start_time: "2026-12-09T22:30:00Z" }, noOffset) === "2026-12-10" && await dayOf({ start_time: "2026-07-01T00:30:00+03:00" }, noOffset) === "2026-07-01");
ok("abroad: the day where the phone was", await dayOf({ start_time: "2026-12-10T10:00:00+09:00" }, { start_zone_offset_seconds: 32400 }) === "2026-12-10");

r = await post(msg({ nutrition: [meal("o", { meal_type: undefined, protein_grams: undefined })] }));
ok("a custom meal is other; a missing amount is empty, not 0", r.sent.p_records[0].meal === "other" && r.sent.p_records[0].protein_g === null, r.sent);
r = await post(msg({ nutrition: [meal("a", { calories: -5 }), meal("b", { calories: "410" }), meal("c", { start_time: "2026-12-10" }), meal(""), null, meal("ok")] }));
ok("unreadable records are counted, the good one is stored", r.sent.p_records.length === 1 && r.body.unreadable === 4, r);
r = await post(msg({ nutrition: [meal("e", { calories: 500 }, { last_modified_time: "2026-12-10T20:00:00+02:00" }), meal("e")] }));
ok("the same record twice: the newest", r.sent.p_records.length === 1 && r.sent.p_records[0].kcal === 500, r.sent);
r = await post(msg({ deleted: [{ type: "nutrition", id: "m1" }, { type: "steps", id: "s" }] })); ok("a deleted meal is passed on, other types are not", r.sent.p_deleted.join() === "m1", r);
r = await post(msg({ nutrition: [meal("m1")], deleted: [{ type: "nutrition", id: "m1" }] })); ok("a record still present is not deleted", r.sent.p_deleted.length === 0, r);
r = await post(msg({ steps: [{ count: 5 }] })); ok("other data types are ignored", r.status === 200 && r.asked === 0, r);
consent = false; r = await post(msg({ nutrition: [meal("c")] })); ok("no wearable consent: nothing stored", r.body.skipped && !r.sent, r); consent = true;
dbError = "secret detail"; r = await post(msg({ nutrition: [meal("f")] })); ok("database fault: 500 without details, so the phone resends", r.status === 500 && !JSON.stringify(r.body).includes("secret"), r);

console.log(bad ? `${bad} FAILED` : "ALL PASSED"); process.exit(bad ? 1 : 0);
