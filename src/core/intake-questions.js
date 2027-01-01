// The intake questions, and the rules for reading the answers. Plain JS, no
// React and no imports: the intake page, Coach's review card and the node test
// all use this one file.
//
// Step 10 Phase 4. Question texts approved by John 27 Dec 2026 (Claude Doc
// "PT app — Intake questions"); Garmin and the body composition wording 1 Jan
// 2027. An option's id never changes, only its text. Change a text or an option → change
// INTAKE_VERSION, because stored answers name the version they were given on.
//
// Answers are one flat object, field id → value:
//   text, longtext, date   string
//   number                 number
//   choice                 option id
//   multi                  array of option ids
//
// NEVER put a real person's answers in this repo: not in a test, a fixture, a
// comment or a report. The repo is public and answers are health data.

export const INTAKE_VERSION = "2027-01-01-v1";

const o = (id, fi, en) => ({ id, fi, en });
const YES_NO = [o("yes", "Kyllä", "Yes"), o("no", "Ei", "No")];
const ENDURANCE = ["run", "swim", "bike", "ski", "cardio"];

// `when: { field, any }` = shown only if that field holds one of these options.
// `alone: true` on an option = picking it clears the others ("none").
export const INTAKE_SECTIONS = [
  {
    id: "goals", fi: "Tavoitteet", en: "Goals",
    questions: [
      { n: 1, fi: "Mitkä ovat tärkeimmät tavoitteesi seuraaville 3–6 kuukaudelle? Enintään kolme, tärkein ensin.",
        en: "What are your main goals for the next 3–6 months? Up to three, most important first.",
        use: "Programme focus, goals text",
        fields: [
          { id: "goal1", type: "text", required: true, fi: "1. tavoite", en: "Goal 1" },
          { id: "goal2", type: "text", fi: "2. tavoite", en: "Goal 2" },
          { id: "goal3", type: "text", fi: "3. tavoite", en: "Goal 3" },
        ] },
      { n: 2, fi: "Jos saavutat ne, mikä muuttuu arjessasi?", en: "If you reach them, what changes for you?",
        use: "What to track daily", fields: [{ id: "goalWhy", type: "longtext" }] },
      { n: 3, fi: "Onko sinulla tiedossa kilpailu tai tapahtuma? Mikä, milloin ja mikä on tavoitteesi?",
        en: "Is there a race or event ahead? What, when, and your target?",
        use: "Build and taper dates", fields: [{ id: "event", type: "longtext" }] },
    ],
  },
  {
    id: "today", fi: "Harjoittelu nyt", en: "Training today",
    questions: [
      { n: 4, fi: "Harjoitteletko nyt säännöllisesti, vaihtelevasti vai palaatko tauolta?",
        en: "Do you train regularly now, on and off, or are you returning from a break?",
        use: "Easing-in weeks",
        fields: [{ id: "rhythm", type: "choice", required: true, options: [
          o("regular", "Säännöllisesti", "Regularly"), o("varies", "Vaihtelevasti", "On and off"),
          o("returning", "Palaan tauolta", "Returning from a break")] }] },
      { n: 5, fi: "Mitä liikuntaa harrastat tavallisella viikolla ja kuinka paljon?",
        en: "What do you do in a normal week, and how much?",
        use: "Starting volume", fields: [{ id: "weekNow", type: "longtext" }] },
      { n: 6, fi: "Mitä haluat ohjelmaasi?", en: "What do you want in your programme?",
        use: "Session types",
        fields: [
          // Ids are the standard slot ids of program-schema.js, plus "other".
          { id: "types", type: "multi", required: true, options: [
            o("strength", "Voima", "Strength"), o("run", "Juoksu", "Run"), o("walk", "Kävely", "Walk"),
            o("swim", "Uinti", "Swim"), o("bike", "Pyöräily", "Bike"), o("ski", "Hiihto", "Ski"),
            o("yoga", "Jooga", "Yoga"), o("cardio", "Muu kestävyys", "Other cardio"),
            o("other", "Muu laji", "Another sport")] },
          { id: "typesOther", type: "text", when: { field: "types", any: ["other"] }, fi: "Mikä laji?", en: "Which sport?" },
        ] },
      { n: 7, when: { field: "types", any: ENDURANCE },
        fi: "Kestävyysharjoittelu: viikkomäärä, viime kuukauden pisin harjoitus ja tuore tulos, jos on.",
        en: "Endurance training: weekly volume, longest session in the last month, any recent result.",
        use: "Starting distances and paces", fields: [{ id: "endurance", type: "longtext" }] },
      { n: 8, when: { field: "types", any: ["strength"] },
        fi: "Voimaharjoittelu: mitkä liikkeet osaat hyvin?", en: "Strength training: which lifts are you comfortable with?",
        use: "Exercise choice, rep ranges", fields: [{ id: "lifts", type: "longtext" }] },
      { n: 9, when: { field: "types", any: ["strength"] },
        fi: "Onko RPE-asteikko (1–10) sinulle tuttu?", en: "Do you know the RPE scale (1–10)?",
        use: "How sets are written", fields: [{ id: "rpe", type: "choice", options: YES_NO }] },
    ],
  },
  {
    id: "place", fi: "Paikka ja aika", en: "Place and time",
    questions: [
      { n: 10, fi: "Missä harjoittelet ja mitä välineitä siellä on?", en: "Where do you train, and what equipment is there?",
        use: "Exercise choice, swaps", fields: [{ id: "venue", type: "longtext", required: true }] },
      { n: 11, fi: "Kuinka usein olet reissussa tai ilman salia?", en: "How often are you travelling or without a gym?",
        use: "No-gym session", fields: [{ id: "away", type: "text" }] },
      { n: 12, fi: "Minä päivinä voit harjoitella? Onko kiinteitä menoja?", en: "Which days can you train? Any fixed commitments?",
        use: "Weekly schedule",
        fields: [
          // Ids are the schedule's own day numbers (0 = Sunday), Monday first.
          { id: "days", type: "multi", required: true, options: [
            o("1", "Ma", "Mon"), o("2", "Ti", "Tue"), o("3", "Ke", "Wed"), o("4", "To", "Thu"),
            o("5", "Pe", "Fri"), o("6", "La", "Sat"), o("0", "Su", "Sun")] },
          { id: "commitments", type: "text", fi: "Kiinteät menot", en: "Fixed commitments" },
        ] },
      { n: 13, fi: "Kuinka pitkä harjoitus on realistinen arkena ja viikonloppuna?",
        en: "How long can a session realistically be on weekdays and at weekends?",
        use: "Exercises per session",
        fields: [
          { id: "minWeekday", type: "number", min: 5, max: 600, unit: "min", fi: "Arkena", en: "Weekdays" },
          { id: "minWeekend", type: "number", min: 5, max: 900, unit: "min", fi: "Viikonloppuna", en: "Weekends" },
        ] },
      { n: 14, fi: "Milloin haluat aloittaa?", en: "When do you want to start?",
        use: "Start date", fields: [{ id: "start", type: "date" }] },
    ],
  },
  {
    id: "health", fi: "Terveys", en: "Health",
    note_fi: "Nämä ovat terveystietoja. Harjoitteluun vaikuttavat vamma- ja terveystiedot siirretään ohjelmaasi, ja sen jälkeen vastaukset poistetaan.",
    note_en: "This section is health data. The injury and health details that matter for training are copied into your programme; the answers are then deleted.",
    questions: [
      // Required so that "no" is a real answer and never a skipped question.
      { n: 15, fi: "Onko sinulla vammoja, leikkauksia tai sairauksia, jotka vaikuttavat harjoitteluun?",
        en: "Do you have injuries, surgeries or conditions that affect training?",
        hint_fi: "Jos ei ole, kirjoita ”ei”.", hint_en: "If none, write \"no\".",
        use: "Exercises to avoid", fields: [{ id: "injuries", type: "longtext", required: true }] },
      { n: 16, fi: "Onko lääkäri tai fysioterapeutti rajoittanut jotain tai antanut luvan johonkin?",
        en: "Has a doctor or physio restricted or cleared anything?",
        hint_fi: "Jos ei ole, kirjoita ”ei”.", hint_en: "If not, write \"no\".",
        use: "Hard limits", fields: [{ id: "restrictions", type: "longtext", required: true }] },
      { n: 17, fi: "Onko jotain, mitä kannattaa seurata päivittäin, esim. kipu tai energia?",
        en: "Is there anything worth following daily, such as pain or energy?",
        use: "Daily 1–5 scale", fields: [{ id: "dailyScale", type: "text" }] },
      { n: 18, fi: "Huonona päivänä: jätätkö harjoituksen väliin vai teetkö kevyemmän version?",
        en: "On a bad day, do you skip the session or do an easier version?",
        use: "Easier options",
        fields: [{ id: "badDay", type: "choice", options: [
          o("skip", "Jätän väliin", "Skip it"), o("easier", "Teen kevyemmän version", "Do an easier version")] }] },
      { n: 19, fi: "Istutko työssäsi paljon? Missä tunnet jäykkyyttä?", en: "Do you sit a lot at work? Where do you feel stiff?",
        use: "Mobility routine", fields: [{ id: "stiff", type: "longtext" }] },
    ],
  },
  {
    id: "progress", fi: "Seuranta", en: "Following progress",
    questions: [
      { n: 20, fi: "Mitä laitetta käytät?", en: "Which device do you use?",
        use: "Wearable connection",
        fields: [
          { id: "device", type: "multi", options: [
            o("oura", "Oura", "Oura"), o("polar", "Polar", "Polar"), o("garmin", "Garmin", "Garmin"), o("other", "Muu", "Other"),
            { ...o("none", "Ei mitään", "None"), alone: true }] },
          { id: "deviceOther", type: "text", when: { field: "device", any: ["other"] }, fi: "Mikä laite?", en: "Which device?" },
        ] },
      { n: 21, when: { field: "types", any: ENDURANCE },
        fi: "Tiedätkö maksimisykkeesi? Miten se on mitattu?", en: "Do you know your maximum heart rate? How was it measured?",
        use: "Heart-rate zones",
        fields: [
          { id: "maxHr", type: "number", min: 100, max: 240, unit: "bpm", fi: "Maksimisyke", en: "Maximum heart rate" },
          { id: "maxHrHow", type: "text", fi: "Miten mitattu", en: "How measured" },
        ] },
      { n: 22, fi: "Mitä haluat seurata?", en: "What do you want to track?",
        use: "Daily checks and charts",
        fields: [{ id: "track", type: "multi", options: [
          o("weight", "Paino", "Weight"), o("nutrition", "Ravinto", "Nutrition"), o("sleep", "Uni", "Sleep"),
          o("steps", "Askeleet", "Steps"), o("alcohol", "Alkoholi", "Alcohol"),
          { ...o("none", "Ei mitään näistä", "None of these"), alone: true }] }] },
      { n: 23, when: { field: "track", any: ["nutrition"] },
        fi: "Ravintotavoitteita varten: pituus, paino, syntymävuosi ja sukupuoli.",
        en: "For nutrition targets: height, weight, year of birth and sex.",
        use: "Calorie and macro targets",
        fields: [
          { id: "height", type: "number", min: 100, max: 250, unit: "cm", fi: "Pituus", en: "Height" },
          { id: "weight", type: "number", min: 30, max: 300, unit: "kg", fi: "Paino", en: "Weight" },
          { id: "birthYear", type: "number", min: 1920, max: 2010, fi: "Syntymävuosi", en: "Year of birth" },
          { id: "sex", type: "choice", fi: "Sukupuoli", en: "Sex", options: [
            o("female", "Nainen", "Female"), o("male", "Mies", "Male"), o("unsaid", "En halua kertoa", "Prefer not to say")] },
        ] },
      { n: 24, fi: "Mitä testejä voit tehdä? Viimeisin tulos ja päivä.", en: "Which tests can you do? Latest result and date.",
        use: "Test schedule, baseline",
        fields: [
          { id: "tests", type: "multi", options: [
            o("inbody", "Kehonkoostumusmittaus", "Body composition measurement"), o("vo2max", "VO2max", "VO2max"), o("trial", "Aikakoe", "Time trial"),
            { ...o("none", "Ei mitään", "None"), alone: true }] },
          { id: "testResults", type: "text", when: { field: "tests", any: ["inbody", "vo2max", "trial"] },
            fi: "Viimeisin tulos ja päivä", en: "Latest result and date" },
        ] },
      { n: 25, fi: "Haluatko lyhyen tekniikkavinkin jokaiseen liikkeeseen?", en: "Do you want a short technique cue on each exercise?",
        use: "Exercise cues", fields: [{ id: "cues", type: "choice", options: YES_NO }] },
      { n: 26, fi: "Onko vielä jotain, mitä minun pitäisi tietää?", en: "Anything else I should know?",
        use: "Coach's judgement", fields: [{ id: "else", type: "longtext" }] },
    ],
  },
];

/** Longest text kept per field. The database refuses 60,000 bytes in all. */
export const MAX_TEXT = 1200;

const shown = (when, answers) => {
  if (!when) return true;
  const v = answers[when.field];
  return (Array.isArray(v) ? v : [v]).some((x) => when.any.includes(x));
};

/** The sections with only the questions and fields these answers call for. */
export function visibleSections(answers) {
  const a = answers || {};
  return INTAKE_SECTIONS.map((s) => ({
    ...s,
    questions: s.questions
      .filter((q) => shown(q.when, a))
      .map((q) => ({ ...q, fields: q.fields.filter((f) => shown(f.when, a)) })),
  }));
}

function cleanValue(f, v) {
  if (v == null) return undefined;
  if (f.type === "multi") {
    const picked = f.options.filter((x) => Array.isArray(v) && v.includes(x.id));
    const alone = picked.find((x) => x.alone);
    const ids = (alone ? [alone] : picked).map((x) => x.id);
    return ids.length ? ids : undefined;
  }
  if (f.type === "choice") return f.options.some((x) => x.id === v) ? v : undefined;
  if (f.type === "number") {
    const n = typeof v === "number" ? v : parseFloat(String(v).trim().replace(",", "."));
    return Number.isFinite(n) && n >= f.min && n <= f.max ? n : undefined;
  }
  const t = String(v).trim().slice(0, MAX_TEXT);
  if (f.type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : undefined;
  return t || undefined;
}

/**
 * What may be sent: known fields, valid values, and nothing from a question the
 * person can no longer see. Someone who types a body weight and then un-ticks
 * nutrition has not chosen to send that weight.
 */
export function cleanAnswers(answers) {
  const all = {};
  INTAKE_SECTIONS.forEach((s) => s.questions.forEach((q) => q.fields.forEach((f) => {
    const v = cleanValue(f, (answers || {})[f.id]);
    if (v !== undefined) all[f.id] = v;
  })));
  const out = {};
  visibleSections(all).forEach((s) => s.questions.forEach((q) => q.fields.forEach((f) => {
    if (all[f.id] !== undefined) out[f.id] = all[f.id];
  })));
  return out;
}

/**
 * What stops sending, in page order: [{ n, id, why }]. why "required" = empty;
 * "invalid" = something is typed that would be dropped, e.g. a max HR of 17.
 */
export function problems(answers) {
  const clean = cleanAnswers(answers);
  const out = [];
  visibleSections(clean).forEach((s) => s.questions.forEach((q) => q.fields.forEach((f) => {
    if (clean[f.id] !== undefined) return;
    const raw = (answers || {})[f.id];
    const typed = Array.isArray(raw) ? raw.length > 0 : raw != null && String(raw).trim() !== "";
    if (typed) out.push({ n: q.n, id: f.id, why: "invalid" });
    else if (f.required) out.push({ n: q.n, id: f.id, why: "required" });
  })));
  return out;
}

/**
 * For Coach's review: every question the client was asked, with a readable
 * answer. An unanswered one is listed with text null, never left out.
 */
export function reviewRows(answers, lang = "en") {
  const a = cleanAnswers(answers);
  const read = (f) => {
    const v = a[f.id];
    if (v === undefined) return null;
    if (f.options) return (Array.isArray(v) ? v : [v]).map((id) => f.options.find((x) => x.id === id)[lang]).join(", ");
    return f.unit ? `${v} ${f.unit}` : String(v);
  };
  return visibleSections(a).flatMap((s) => s.questions.map((q) => {
    const parts = q.fields
      .map((f) => ({ label: f[lang], text: read(f) }))
      .filter((p) => p.text !== null)
      .map((p) => (p.label && q.fields.length > 1 ? `${p.label}: ${p.text}` : p.text));
    return { n: q.n, section: s.id, question: q[lang], use: q.use, text: parts.length ? parts.join("\n") : null };
  }));
}
