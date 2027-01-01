// node briefs/data/break-rule/break-rule.cases.mjs → must end "0 failed".
// Made-up scores only.
import { breakState } from "./break-rule.mjs";

const rule = { scaleId: "s", breakAt: 4, cautionAt: 3, releaseAt: 2, minDays: 3, flag: { id: "s-flag" }, test: { id: "s-test" } };
const isLeg = (id) => id === "leg";
const rec = (v) => {
  const [score, ...words] = String(v).split(" ");
  const r = { choices: {} };
  if (score !== "-") r.scales = { s: Number(score) };
  if (words.includes("leg")) r.loads = { leg: [{ w: 1, r: 5 }] };
  if (words.includes("swap")) r.loads = { "leg::pull-up": [{ w: 0, r: 5 }] };
  if (words.includes("button")) r.choices["s-test"] = "treadmill";
  if (words.includes("yes")) r.choices["s-flag"] = "yes";
  return r;
};
let passed = 0, failed = 0;
const check = (name, days, want) => {
  const log = Object.fromEntries(Object.entries(days).map(([d, v]) => ["2027-01-" + d, rec(v)]));
  const got = Object.keys(want).map((d) => breakState(rule, log, "2027-01-" + d, isLeg).phase).join();
  if (got === Object.values(want).join()) passed += 1;
  else { failed += 1; console.log("FAIL", name, "got", got, "wanted", Object.values(want).join()); }
};
check("4 then no scores stays closed", { "01": 4 }, { "01": "break", "04": "break", 20: "break" });
check("4, 2 the next day: not before day 3", { "01": 4, "02": 2 }, { "02": "break", "03": "break", "04": "ease" });
check("4, 2, 3: the 3 keeps it closed", { "01": 4, "02": 2, "03": 3 }, { "04": "break", "09": "break" });
check("a 3 after three days releases nothing", { "01": 4, "04": 3, "05": 3 }, { "04": "break", "05": "break" });
check("a late 2 releases that day", { "01": 4, "04": 3, "06": 2 }, { "05": "break", "06": "ease" });
check("a new 4 restarts the three days", { "01": 4, "03": 4, "04": 2 }, { "04": "break", "05": "break", "06": "ease" });
check("a 1 releases like a 2", { "01": 4, "05": 1 }, { "05": "ease" });
check("leg workout, then a 2 the next day opens all", { "01": 4, "04": 2, "05": "2 leg", "06": 2 }, { "04": "ease", "05": "ease", "06": "none" });
check("the button counts as the first step", { "01": 4, "04": "2 button", "05": 1 }, { "04": "ease", "05": "none" });
check("first step, then no score: still waiting", { "01": 4, "04": "2 leg", "05": "-" }, { "05": "ease", 12: "ease" });
check("first step, next day 3, later 2", { "01": 4, "04": "2 leg", "05": 3, "06": 2 }, { "05": "ease", "06": "none" });
check("first step, next day 4: a new break", { "01": 4, "04": "2 leg", "05": 4 }, { "05": "break" });
check("a leg set during the break is not the first step", { "01": 4, "02": "2 leg", "04": 2, "05": 2 }, { "04": "ease", "05": "ease" });
check("an upper-body swap is not the first step", { "01": 4, "04": "2 swap", "05": 2 }, { "05": "ease" });
check("3 without a break: caution until a 2", { "01": 3, "02": "-", "03": 2 }, { "01": "caution", "02": "caution", "03": "none" });
check("3 then 4", { "01": 3, "02": 4 }, { "02": "break" });
check("3 with a yes counts as 4", { "01": "3 yes" }, { "01": "break", "03": "break" });
check("2 with a yes does not", { "01": "2 yes" }, { "01": "none" });
check("4, 2, then a 3 on the first possible day releases nothing", { "01": 4, "02": 2, "04": 3 }, { "03": "break", "04": "break", "06": "break" });
check("4, 2, then a day without a score opens on time", { "01": 4, "02": 2, "04": "-" }, { "04": "ease" });
check("no logs at all", {}, { "01": "none" });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
