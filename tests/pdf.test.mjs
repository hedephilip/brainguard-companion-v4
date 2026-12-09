import test from "node:test";
import assert from "node:assert/strict";

import { buildClinicalReport, clinicalReportModel } from "../src/report/pdf.js";
import { STRINGS } from "../src/ui/i18n.js";

const t = (key, vars) => {
  let value = STRINGS[key] === undefined ? key : STRINGS[key];
  if (vars) for (const [k, v] of Object.entries(vars)) value = value.split(`{${k}}`).join(String(v));
  return value;
};

const summary = {
  index: 64,
  coverage: 0.9,
  partial: false,
  domains: {
    heart: { value: 58, coverage: 1 },
    sleep: { value: 72, coverage: 1 },
    mind: { value: 61, coverage: 0.8 },
    senses: { value: 80, coverage: 1 },
    motion: { value: 70, coverage: 0.5 }
  },
  factors: {
    sleep: { value: 72, n: 7 },
    bp: { value: 58, n: 3 },
    move: { value: 44, n: 5 }
  }
};

const flags = [
  {
    id: "sleep_short",
    sev: "act",
    titleKey: "in_sleep_t",
    bodyKey: "in_sleep_b",
    vars: { h: "5.9" },
    reasons: [],
    prov: { basis: "Sabia 2021", threshold: "7-day mean sleep < 6.5 h", rulesetVersion: "2026.12.07", verified: false }
  }
];

function asText(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

test("the report is a structurally valid PDF", () => {
  const { bytes } = buildClinicalReport({
    t,
    profile: { ageBand: "55-64", sex: "female", country: "MY" },
    summary,
    insights: flags,
    sessions: [],
    checks: [],
    fingerprint: "abcd-ef01-2345",
    ruleset: "2026.12.07"
  });
  const text = asText(bytes);

  assert.ok(text.startsWith("%PDF-1.4"), "must start with a PDF header");
  assert.ok(text.trimEnd().endsWith("%%EOF"), "must end with EOF");
  assert.ok(text.includes("/Type /Catalog"));
  assert.ok(text.includes("/Type /Page"));
  assert.ok(text.includes("startxref"));
  assert.ok(text.includes("/Helvetica"));

  const startxref = Number(text.slice(text.lastIndexOf("startxref") + 9).trim().split("\n")[0]);
  assert.equal(text.slice(startxref, startxref + 4), "xref", "startxref must point at the xref table");
});

test("the xref table has one entry per object plus the free entry", () => {
  const { bytes } = buildClinicalReport({ t, summary, insights: [], sessions: [], checks: [], fingerprint: "", ruleset: "1" });
  const text = asText(bytes);
  const size = Number(text.match(/\/Size (\d+)/)[1]);
  const rows = text.slice(text.indexOf("xref"), text.indexOf("trailer")).trim().split("\n");
  assert.equal(rows.length - 2, size, "header plus free entry plus one row per object");
});

test("report text carries the disclaimer and the fingerprint", () => {
  const { bytes } = buildClinicalReport({
    t,
    summary,
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "abcd-ef01-2345",
    ruleset: "2026.12.07"
  });
  const text = asText(bytes);
  assert.ok(text.includes("abcd-ef01-2345"));
  assert.ok(text.includes("Not a diagnosis"), "the clinical caveat must be printed");
});

test("a sparse report still renders", () => {
  const { bytes, pages } = buildClinicalReport({
    t,
    summary: { index: null, coverage: 0, partial: true, domains: {}, factors: {} },
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "",
    ruleset: "1"
  });
  assert.ok(pages >= 1);
  assert.ok(bytes.length > 500);
});

test("long content paginates rather than overflowing", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({
    id: `x${i}`,
    sev: "watch",
    titleKey: "in_bp_t",
    bodyKey: "in_bp_b",
    vars: { v: "150/95" },
    reasons: [{ key: "r_face", vars: {} }],
    prov: { basis: "basis", threshold: "threshold", rulesetVersion: "1", verified: false }
  }));
  const { pages } = buildClinicalReport({ t, summary, insights: many, sessions: [], checks: [], fingerprint: "", ruleset: "1" });
  assert.ok(pages >= 2, "long reports spill onto a second page");
});

test("non-Latin characters cannot corrupt the stream", () => {
  const { bytes } = buildClinicalReport({
    t,
    profile: { ageBand: "55–64", sex: "female", country: "MY" },
    summary,
    insights: [
      {
        id: "x",
        sev: "act",
        titleKey: "in_bp_t",
        vars: { v: "150/95" },
        reasons: [],
        prov: { basis: "Sabéa — 2021", threshold: "≥ 140", rulesetVersion: "1", verified: false }
      }
    ],
    sessions: [],
    checks: [],
    fingerprint: "",
    ruleset: "1"
  });
  const text = asText(bytes);
  assert.ok(!/[\u0100-\uFFFF]/.test(text), "no characters outside Latin-1 leak into the file");
});

test("sections can be switched off independently", () => {
  const full = buildClinicalReport({ t, summary, insights: flags, sessions: [], checks: [], fingerprint: "", ruleset: "1" });
  const bare = buildClinicalReport({
    t,
    summary,
    insights: flags,
    sessions: [],
    checks: [],
    fingerprint: "",
    ruleset: "1",
    options: { includeDomains: false, includeFactors: false, includeFlags: false, includeChecks: false, includeSensors: false }
  });

  const asText2 = (bytes) => {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return out;
  };

  const fullText = asText2(full.bytes);
  const bareText = asText2(bare.bytes);

  assert.ok(fullText.includes("Domain scores"));
  assert.ok(!bareText.includes("Domain scores"), "domains were switched off");
  assert.ok(!bareText.includes("Factor averages"), "factors were switched off");
  assert.ok(bareText.includes("Not a diagnosis"), "the disclaimer is never optional");
  assert.ok(bare.bytes.length < full.bytes.length, "a shorter document should be smaller");
});

test("an options object is optional and defaults to everything on", () => {
  const result = buildClinicalReport({ t, summary, insights: [], sessions: [], checks: [], fingerprint: "", ruleset: "1" });
  const text = (() => {
    let out = "";
    for (let i = 0; i < result.bytes.length; i += 1) out += String.fromCharCode(result.bytes[i]);
    return out;
  })();
  assert.ok(text.includes("Domain scores"));
  assert.ok(text.includes("Factor averages"));
});
test("the printable model and the PDF obey the same section switches", () => {
  const summary = { index: 64, coverage: 0.5, partial: true, domains: {}, factors: {} };
  const base = { t, summary, insights: [], sessions: [], checks: [], fingerprint: "abcd-ef01-2345", ruleset: "1" };

  const full = clinicalReportModel(base);
  const bare = clinicalReportModel({ ...base, options: { includeDomains: false, includeFactors: false, includeFlags: false, includeChecks: false, includeSensors: false } });

  const headings = (blocks) => blocks.filter((b) => b.kind === "heading").map((b) => b.text);

  assert.ok(headings(full).includes("Domain scores"), "domains section is described for printing");
  assert.ok(!headings(bare).includes("Domain scores"), "a disabled section must not reach the printed page");
  assert.ok(!headings(bare).includes("Factor averages"));
  assert.ok(headings(full).includes("Flagged items"));
  assert.ok(!headings(bare).includes("Flagged items"));

  // Every printable block is a kind the PDF renderer knows, so neither output
  // can silently drop content the other carries.
  const known = new Set(["line", "heading", "table", "rule", "space"]);
  for (const block of full) assert.ok(known.has(block.kind), `unexpected block kind ${block.kind}`);
});

test("the printed model keeps the disclaimer and the fingerprint", () => {
  const blocks = clinicalReportModel({
    t,
    summary: { index: 50, coverage: 0.4, partial: false, domains: {}, factors: {} },
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "abcd-ef01-2345",
    ruleset: "1"
  });
  const text = blocks.filter((b) => b.kind === "line").map((b) => b.text).join("\n");
  assert.ok(text.includes("Not a diagnosis"), "the caveat must survive on paper too");
  // The fingerprint is page furniture in the PDF footer, so it is not a body
  // block; the print view stamps it into the header instead (see static test).
  assert.ok(!text.includes("Fingerprint"), "footer furniture must not be duplicated in the body");
});
test("no column header ships an unsubstituted placeholder", () => {
  const blocks = clinicalReportModel({
    t,
    summary: { index: 51, coverage: 0.5, partial: true, domains: {}, factors: {} },
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "",
    ruleset: "1"
  });
  for (const block of blocks) {
    if (block.kind !== "table") continue;
    for (const column of block.columns) {
      assert.ok(!/\{[a-z]+\}/.test(column.label), `column header leaked a placeholder: ${column.label}`);
    }
  }
});
/* A 1x1 baseline JPEG, enough to exercise the DCTDecode path. */
const TINY_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";

test("embeds an attached photo as an image, and skips unreadable data", () => {
  const base = {
    t,
    summary: { index: 50, coverage: 0.5, partial: true, domains: {}, factors: {} },
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "abcd-ef01"
  };

  const withPhoto = buildClinicalReport({ ...base, photo: TINY_JPEG });
  const text = new TextDecoder("latin1").decode(withPhoto.bytes);
  assert.ok(text.includes("/Subtype /Image"), "the image object must be written");
  assert.ok(text.includes("/Filter /DCTDecode"), "JPEG data must not be re-encoded");
  assert.ok(text.includes("/XObject"), "the page must reference the image resource");
  assert.ok(text.includes("/Im1"), "the image must be named for its draw call");

  const junk = buildClinicalReport({ ...base, photo: "not-an-image" });
  const junkText = new TextDecoder("latin1").decode(junk.bytes);
  assert.ok(!junkText.includes("/Subtype /Image"), "unreadable data must not corrupt the file");
  assert.ok(junk.bytes.length > 100);
});

test("camera captures reach the clinician document", () => {
  const base = {
    t,
    summary: { index: 50, coverage: 0.5, partial: true, domains: {}, factors: {} },
    insights: [],
    sessions: [],
    checks: [],
    fingerprint: "abcd-ef01"
  };

  const captures = [
    {
      ts: Date.UTC(2026, 11, 9),
      region: "eyes",
      signs: ["conjunctival_pallor"],
      level: "urgent",
      flash: false,
      quality: [],
      photo: null
    }
  ];

  const withCapture = clinicalReportModel({ ...base, captures });
  const heading = withCapture.find((b) => b.kind === "heading" && b.text === t("rep_captures_head"));
  assert.ok(heading, "the report must carry a camera captures section");

  const table = withCapture.find((b) => b.kind === "table" && b.rows.some((r) => r.includes(t("cap_t_eyes"))));
  assert.ok(table, "the capture must appear as a table row");
  const row = table.rows.find((r) => r.includes(t("cap_t_eyes")));
  assert.ok(row.includes(t("cap_sign_conjunctival_pallor")), "the reported sign must be named");
  assert.ok(row.includes(t("level_urgent")), "the level must travel with the row");
  assert.ok(row.includes(t("rep_flash_no")), "the flash flag must be recorded");

  const empty = clinicalReportModel({ ...base, captures: [] });
  assert.ok(
    !empty.some((b) => b.kind === "heading" && b.text === t("rep_captures_head")),
    "an empty section must not be printed"
  );
});
