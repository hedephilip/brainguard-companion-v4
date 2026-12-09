import test from "node:test";
import assert from "node:assert/strict";

import {
  addConsultRequest,
  addMedicine,
  buildConsultRequest,
  removeMedicine,
  validBarcode
} from "../src/domain/care.js";

const NOW = Date.UTC(2026, 11, 9, 9, 0, 0);

test("barcodes are checksum-checked so a misread is not stored as an identity", () => {
  assert.equal(validBarcode("4006381333931"), true, "valid EAN-13");
  assert.equal(validBarcode("036000291452"), true, "valid UPC-A");
  assert.equal(validBarcode("4006381333930"), false, "wrong check digit");
  assert.equal(validBarcode("12345"), false, "wrong length");
  assert.equal(validBarcode(""), false);
  assert.equal(validBarcode(null), false);
});

test("a medicine needs a name, and a scanned code must be valid", () => {
  const doc = {};
  assert.equal(addMedicine(doc, { name: "" }, NOW).error, "med_name_required");
  assert.equal(addMedicine(doc, { name: "Metformin", barcode: "4006381333929" }, NOW).error, "med_barcode_invalid");

  const ok = addMedicine(doc, { name: "Metformin", dose: "500 mg", barcode: "4006381333931", times: ["08:00", "20:00"] }, NOW);
  assert.ok(ok.ok);
  assert.equal(doc.medicines.length, 1);
  assert.deepEqual(doc.medicines[0].times, ["08:00", "20:00"]);
});

test("scanning the same box twice does not duplicate the medicine", () => {
  const doc = {};
  addMedicine(doc, { name: "Metformin", barcode: "4006381333931" }, NOW);
  const again = addMedicine(doc, { name: "Metformin again", barcode: "4006381333931" }, NOW);
  assert.equal(again.existing, true);
  assert.equal(doc.medicines.length, 1);
});

test("medicines can be removed and the list stays bounded", () => {
  const doc = {};
  const first = addMedicine(doc, { name: "Aspirin" }, NOW);
  assert.equal(removeMedicine(doc, first.medicine.id), true);
  assert.equal(doc.medicines.length, 0);

  for (let i = 0; i < 60; i += 1) addMedicine(doc, { name: `Medicine ${i}` }, NOW + i);
  assert.ok(doc.medicines.length <= 40);
});

test("a consult request needs a reason and records its urgency", () => {
  assert.equal(buildConsultRequest({}, NOW).error, "consult_reason_required");

  const built = buildConsultRequest({ reason: "Chest tightness on stairs", urgency: "now", note: "Twice this week" }, NOW);
  assert.ok(built.ok);
  assert.equal(built.request.urgency, "now");
  assert.equal(built.request.status, "prepared");

  const fallback = buildConsultRequest({ reason: "Rash", urgency: "nonsense" }, NOW);
  assert.equal(fallback.request.urgency, "soon", "an unknown urgency must not silently become emergency");
});

test("prepared consults are stored on the record", () => {
  const doc = {};
  const built = buildConsultRequest({ reason: "Review blood pressure" }, NOW);
  addConsultRequest(doc, built.request);
  assert.equal(doc.consults.length, 1);
  assert.match(doc.consults[0].id, /^cr/);
});
