/* Builds the one-page competition pitch PDF from the submission text.
 * Run: node tools/pitch.mjs
 * Output: submission/BrainGuard-Companion-pitch.pdf
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Doc, assemble } from "../src/report/pdf.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const doc = new Doc({ title: "BrainGuard Companion", footer: ["BrainGuard Companion", "Heidi Philip · Sabah, Malaysia", "heidi@brainguard.app"] });

const BODY = 8.2;
const SMALL = 7.2;

/* Header ------------------------------------------------------------------ */
doc.line("BrainGuard Companion", { size: 16, bold: true });
doc.line("Know where you stand, and hand your doctor one page.", { size: 9.5 });
doc.line("Heidi Philip · Sabah, Malaysia · heidiphilip · BrainGuard AI (v4.0.0)", { size: SMALL, colour: "0.35 0.38 0.4" });
doc.rule();

/* 1. Problem -------------------------------------------------------------- */
doc.line("1. Problem", { size: 10, bold: true });
doc.line(
  "Most strokes and dementias are preceded by years of modifiable risk that nobody is measuring between appointments. Patients are told to \"watch their blood pressure\" and sent home with nothing to watch it with. Consumer brain-training apps answer this with games that do not transfer; hospital portals answer it with a login the patient cannot use offline. In rural Sabah, where I live, the network is often absent and the nearest specialist is hours away, so neither answer arrives at all.",
  { size: BODY }
);
doc.line(
  "The gap is 12 minutes a week: enough to track the factors that actually move risk, notice a change early, and give a clinician something they will read.",
  { size: BODY }
);

/* 2. Solution ------------------------------------------------------------- */
doc.line("2. Solution", { size: 10, bold: true });
doc.line(
  "A static web app - no account, no server, no network calls - that does four things: (1) logs twelve modifiable factors with a 0-100 index that reports its own coverage; (2) runs four browser-native check-ins (finger tapping, voice, standing balance, reaction time) against the person's own baseline; (3) escalates four presentations (stroke, chest pain, newborn jaundice, hyperglycaemia) to emergency, same-day or routine with the reasons shown; (4) exports a one-page clinical PDF with thresholds and a SHA-256 fingerprint.",
  { size: BODY }
);
doc.line(
  "It works with the phone in aeroplane mode, on a RM 600 Android device, with the data never leaving the handset unless the patient exports it.",
  { size: BODY }
);

/* 3. Uniqueness ----------------------------------------------------------- */
doc.line("3. Uniqueness and innovation", { size: 10, bold: true });
doc.line(
  "Three claims no consumer competitor makes. First, no invented precision: a missing answer is never scored as zero, an index built from three of five domains is stamped PARTIAL, and a trend requires three sessions before it exists. Second, provenance on every insight: each card opens to the threshold it crossed, the evidence shorthand behind it, and an explicit \"not verified\" flag - the software audits its own claims. Third, zero data egress by construction, not by policy: there is no fetch() in the runtime and a test fails the build if one appears.",
  { size: BODY }
);
doc.line(
  "Architecturally: 4,000 lines of dependency-free ES modules, 104 tests across nine suites, a hand-written PDF writer, and a service worker that caches the entire shell.",
  { size: BODY }
);

/* 4. Impact --------------------------------------------------------------- */
doc.line("4. Impact and scalability", { size: 10, bold: true });
doc.line(
  "Primary users are people in the 12 months after a transient ischaemic attack or a first stroke, and the caregivers who watch them. Secondary users are rural clinics with intermittent connectivity. The same build scales from one phone to a district without a server, because there is nothing to scale - distribution is a URL and an install prompt.",
  { size: BODY }
);

/* 5. Feasibility ---------------------------------------------------------- */
doc.line("5. Feasibility and technical approach", { size: 10, bold: true });
doc.line(
  "Already built and running: ten screens, four evaluators, PDF export, encryption at rest, offline shell, 104 passing tests, and a two-pass browser audit that found and fixed six defects before submission. The remaining work is validation and distribution, not invention.",
  { size: BODY }
);
doc.line(
  "Data strategy: nothing is collected centrally. With consent, a clinic can export de-identified check-in summaries from the PDF or the backup file, which is how a validation study would be assembled without a server.",
  { size: BODY }
);

/* 6. Team ----------------------------------------------------------------- */
doc.line("6. Team", { size: 10, bold: true });
doc.line(
  "Solo founder with ten years in trading operations and four years building offline-first clinical tools: WHO SMART Guidelines work, a community decision kit, and this app. I am also the patient population - a stroke survivor - which is why the offline constraint and the honesty constraint are not marketing positions. Clinical input for the escalation rules came from published guidelines, not from a clinician; that is the first gap to close with a partner.",
  { size: BODY }
);

/* 7. Metrics -------------------------------------------------------------- */
doc.line("7. Success metrics", { size: 10, bold: true });
doc.line(
  "Data: 28-day retention above 40%, and at least three measured sessions per user so a baseline exists. UI: task completion under 90 seconds for a daily entry, and zero critical axe violations. Impact: the proportion of escalation checks that lead to a documented clinical contact within 24 hours.",
  { size: BODY }
);

/* 8. Commercialisation ---------------------------------------------------- */
doc.line("8. Commercialisation to $1M annual revenue", { size: 10, bold: true });
doc.line(
  "Not a consumer subscription - that market is crowded and the willingness to pay for prevention is low. The route is B2B2C: a per-patient seat licence to rehabilitation clinics and primary-care groups, where the PDF is the artefact the clinic is buying (40 patients x 20 clinics x USD 25/year is USD 20,000), plus an insurer or employer programme priced per covered life (2,000 lives x USD 8 is USD 16,000). Scaling to USD 1M needs roughly 400 clinic seats or a single national payer pilot; both are procurement conversations, not app-store ones. A funded validation study is the sales collateral that unlocks them, which is why it is the first milestone.",
  { size: BODY }
);

doc.space(4);
doc.line(
  "Not a medical device. No diagnostic claim. Thresholds and citations are stated in the product and flagged unverified where they have not been checked against a primary source.",
  { size: SMALL, colour: "0.4 0.15 0.15" }
);

const contents = doc.finish();
const bytes = assemble(contents, { title: "BrainGuard Companion - pitch" });

await mkdir(resolve(root, "submission"), { recursive: true });
await writeFile(resolve(root, "submission/BrainGuard-Companion-pitch.pdf"), bytes);

console.log(`pages: ${contents.length}`);
console.log(`bytes: ${bytes.length}`);
