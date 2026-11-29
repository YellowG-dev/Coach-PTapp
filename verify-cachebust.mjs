// verify-cachebust.mjs — index.html must ask for the bundle and stylesheet of
// the current COACH_VERSION, so a browser that cached an older build fetches
// the new one. Added 29 Nov 2026: the query stayed at ?v=0.12.2 through 0.13.x
// and 0.14.0 because nothing checked it.
//
//   node verify-cachebust.mjs        # must end "0 failed"
//
// When COACH_VERSION is bumped, change both ?v= values in index.html to match.

import { readFileSync } from "node:fs";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? " — " + detail : ""}`); }
};

const config = readFileSync(new URL("./src/config.jsx", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const version = (config.match(/COACH_VERSION\s*=\s*"([^"]+)"/) || [])[1];

check("COACH_VERSION found in src/config.jsx", Boolean(version));
for (const file of ["bundle.js", "styles.css"]) {
  const refs = [...html.matchAll(new RegExp(`\\./${file.replace(".", "\\.")}\\?v=([^"']+)`, "g"))].map((m) => m[1]);
  check(`index.html loads ${file} exactly once with ?v=`, refs.length === 1, `found ${refs.length}`);
  check(`${file}?v= matches COACH_VERSION (${version})`, refs[0] === version, `index.html has ${refs[0]}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
