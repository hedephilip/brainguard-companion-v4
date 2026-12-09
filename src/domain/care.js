/* BrainGuard Companion — care workflows (medicine scan, consult request).
 *
 * There is no pharmacy database and no server in this build, so a scanned
 * barcode is recorded as evidence and matched against what the person has
 * already saved. The interface says that plainly instead of implying a lookup
 * that did not happen.
 */

/* EAN-13 / UPC-A check digit. A scanner returning a bad checksum is a misread,
 * which is worth catching before it is stored as a medicine identity. */
export function validBarcode(code) {
  const digits = String(code || "").replace(/\D/g, "");
  if (digits.length !== 13 && digits.length !== 12) return false;

  const body = digits.length === 13 ? digits.slice(0, 12) : digits.slice(0, 11);
  const check = Number(digits[digits.length - 1]);
  let sum = 0;

  for (let i = 0; i < body.length; i += 1) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }

  const expected = (10 - (sum % 10)) % 10;
  return expected === check;
}

export const MAX_MEDICINES = 40;

export function addMedicine(doc, input, now = Date.now()) {
  if (!doc.medicines) doc.medicines = [];
  const name = String(input.name || "").trim();
  if (name.length < 2) return { ok: false, error: "med_name_required" };

  const barcode = String(input.barcode || "").trim();
  if (barcode && !validBarcode(barcode)) return { ok: false, error: "med_barcode_invalid" };

  const existing = doc.medicines.find((m) => barcode && m.barcode === barcode);
  if (existing) return { ok: true, medicine: existing, existing: true };

  const medicine = {
    id: `med${now.toString(36)}${Math.floor(Math.random() * 100)}`,
    name,
    dose: String(input.dose || "").trim(),
    times: Array.isArray(input.times) ? input.times.filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 4) : [],
    barcode,
    photo: typeof input.photo === "string" ? input.photo : null,
    addedAt: now
  };

  doc.medicines.push(medicine);
  if (doc.medicines.length > MAX_MEDICINES) doc.medicines = doc.medicines.slice(-MAX_MEDICINES);
  return { ok: true, medicine };
}

export function removeMedicine(doc, id) {
  if (!doc.medicines) return false;
  const before = doc.medicines.length;
  doc.medicines = doc.medicines.filter((m) => m.id !== id);
  return doc.medicines.length < before;
}

/* A consult request is a local handover, not a transmitted booking. */
export function buildConsultRequest(input, now = Date.now()) {
  const reason = String(input.reason || "").trim();
  if (reason.length < 2) return { ok: false, error: "consult_reason_required" };

  return {
    ok: true,
    request: {
      id: `cr${now.toString(36)}`,
      createdAt: now,
      reason,
      urgency: ["routine", "soon", "now"].includes(input.urgency) ? input.urgency : "soon",
      photo: typeof input.photo === "string" ? input.photo : null,
      note: String(input.note || "").trim().slice(0, 400),
      status: "prepared"
    }
  };
}

export function addConsultRequest(doc, request) {
  if (!doc.consults) doc.consults = [];
  doc.consults.push(request);
  return request;
}
