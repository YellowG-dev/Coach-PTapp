# Supabase Edge Functions — source copies

Project `qpkdqyazdzhoohowkouy`. Until 26 Oct 2026 these sources existed only in
Supabase. They are copied here so the code is reviewable and survives the
project. **Supabase is still where they run**; this folder is a record, and a
change here does nothing until it is deployed.

| Function | Deployed version | `verify_jwt` | Copy |
|---|---|---|---|
| `wearable-sync` | **14** (28 Dec 2026, code v11) | true | verbatim |
| `wearable-connect` | **3** (29 Nov 2026) | true | verbatim |
| `wearable-callback` | 2 | false | verbatim (its `shared.ts` still has the pre-heartrate scope string, which it never reads) |
| `wearable-cron` | **3** (27 Dec 2026) | false | verbatim **except the gate key, redacted** |
| `garmin-sync` | **6** (29 Dec 2026) | true | verbatim |
| `client-invite` | **1** (27 Dec 2026) | true | verbatim |
| `nutrition-ingest` | **1** (1 Jan 2027) | **false**, checks its own key | verbatim |
| `wearable-probe` | 3 | — | not copied; its table is gone, deletion candidate |

- Each function deploys its own `shared.ts` copy. The copies differ only in a
  comment line ("keep the copies identical" vs "keep the three copies identical").
- `wearable-sync` history: v7 (24 Oct) asks Oura `workout` and `daily_activity`
  to `end + 2 days` (Oura's end date is exclusive). v8 (26 Oct) adds Polar sport
  ids 9 → `nordicWalking`, 11 → `walking`, 24 → `crossCountrySkiing`, each
  matched against the Oura session with the same start minute.
- `wearable-sync` code v11 (28 Dec 2026): Polar sport id 25 → `crossCountrySkiing`
  (classic style, named by John). Four stored rows relabelled.
  Id 24 is skate style (John, 28 Dec 2026); the comment in the deployed source
  still says "not yet known".
- `wearable-sync` v9 and `wearable-connect` v2 (13 Nov 2026): Oura workout heart
  rate. Oura's workout documents carry none, so v9 asks the `heartrate` series
  for each real session's own time window and stores the average and maximum
  (at least 3 samples, else nothing). The Oura scope string gains `heartrate`;
  a connection made before that answers 401 and the sync carries on without HR
  (`hr.unavailable` in the response) until the person reconnects. Oura rows no
  longer write `hr_avg`/`hr_max` as null, so a re-sync never wipes a stored
  value. `node test-oura-hr.mjs` runs the real source against a fake Oura.
- `garmin-sync` (27-28 Dec 2026): John's own Garmin data through Garmin's
  Personal API. `wearable-cron` calls it last. Detail (zones, load, VO2max, km
  splits) goes to `garmin_workouts` and `garmin_vo2max`; each session is also
  written to `wearable_workouts` as vendor `garmin`, linked by
  `vendor_session_id` = `activity_id`. Sport names are mapped in `map.ts`; an
  unknown one is stored as `garmin:<name>`. Faults show in
  `garmin_sync_state.last_error`, except a refused call, which shows only in the
  cron response. Units in `garmin_workouts.running`: stride and vertical
  oscillation in cm, ground contact in ms, vertical ratio in %.
  Body Battery goes to `garmin_days`; Garmin's heart rate zones to `garmin_zones`,
  one row each time they change. A fault in these two is stored as `extras: ...`
  and never stops the sessions.
  When Garmin does not answer (5xx, timeout) a request is tried up to two more
  times, after 3 and 8 seconds, within 40 seconds of the start. A refusal (4xx) is
  never repeated.
  Climb per km (`ascent_m`) is fitted to Garmin's own elevation gain, because raw
  watch altitude jitters; it is null when the two cannot be matched.
  `node test-garmin-sync.mjs` runs the real source against a fake Garmin.
- `nutrition-ingest` (1 Jan 2027): John's own meals. MyFitnessPal writes them to
  Health Connect on his phone, and the app HC Webhook sends them here, with the key
  in the header `x-nutrition-key`. Table `nutrition_records`, one row per meal;
  `save_nutrition_records` stores a message whole or not at all, and an older copy
  never replaces a newer one. It never writes to `day_logs`: the client app fills its
  own fields from the table (`src/core/food.js` in the client repos). Only records
  from MyFitnessPal count, so a second food app cannot double a day. In HC Webhook,
  Nutrition must stay on "Full": merged records carry no id.
  `node test-nutrition-ingest.mjs` runs the real source against a fake database.
- `withdraw_consent('C2')` also deletes `nutrition_records` (1 Jan 2027).
- The gate against duplicates is in `cardio.js` (`dedupe`, and `matchDay`'s
  answered-session rule), not in the database.
- `wearable-cron` must never be deployed from this copy: its key is a
  placeholder. The real key lives in the deployed function and in the body of
  the pg_cron job `wearable-nightly-sync`. That job is **inactive on purpose**
  since 30 Dec 2026 and only keeps the call and its key; do not delete it.
- The sync runs at **08:17, 15:47 and 21:17 Helsinki time**, summer and winter.
  The active job is `wearable-sync-helsinki` (`17,47 * * * *` UTC): it compares
  the Helsinki clock with those three times and then executes the command of
  `wearable-nightly-sync`. Never on the full hour: all three Garmin runs that
  started on the hour on 29-30 Dec 2026 got 504 from Garmin.
- Secrets used (names only): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_ANON_KEY`, `STATE_SIGNING_KEY`, `OURA_CLIENT_ID/SECRET`,
  `POLAR_CLIENT_ID/SECRET`, `GARMIN_PERSONAL_API_KEY` (lasts a year at most), `NUTRITION_WEBHOOK_KEY` (24 characters or more, the same as in HC Webhook), optional `WEARABLE_RETURN_URL`.

**Rule when changing one:** fetch the deployed source first, change that, deploy,
then commit the deployed bytes here in the same pass — never the other way round.
