/* BrainGuard Companion — first aid reference, communication board, emergency
 * numbers.
 *
 * The first-aid steps are generic public guidance for the minutes before help
 * arrives. They are not treatment instructions and they are not a substitute for
 * a trained responder. The app says so on the page itself, not only in the docs.
 *
 * Emergency numbers are the commonly published national numbers. They are a
 * convenience, not an authority: the user can and should override the number,
 * and the page tells them to confirm it locally.
 */

export const FIRST_AID = [
  {
    id: "stroke",
    titleKey: "fa_stroke_t",
    steps: ["fa_stroke_1", "fa_stroke_2", "fa_stroke_3", "fa_stroke_4", "fa_stroke_5"]
  },
  {
    id: "cardiac",
    titleKey: "fa_cardiac_t",
    steps: ["fa_cardiac_1", "fa_cardiac_2", "fa_cardiac_3", "fa_cardiac_4"]
  },
  {
    id: "choking",
    titleKey: "fa_choking_t",
    steps: ["fa_choking_1", "fa_choking_2", "fa_choking_3", "fa_choking_4"]
  },
  {
    id: "choking_infant",
    titleKey: "fa_choking_i_t",
    steps: ["fa_choking_i_1", "fa_choking_i_2", "fa_choking_i_3", "fa_choking_i_4"]
  },
  {
    id: "seizure",
    titleKey: "fa_seizure_t",
    steps: ["fa_seizure_1", "fa_seizure_2", "fa_seizure_3", "fa_seizure_4"]
  },
  {
    id: "fainting",
    titleKey: "fa_fainting_t",
    steps: ["fa_fainting_1", "fa_fainting_2", "fa_fainting_3"]
  }
];

/* A communication board for someone who cannot speak clearly after a stroke.
 * Large targets, one idea per cell, and speech output where the device has it. */
export const APHASIA_PHRASES = [
  "Yes",
  "No",
  "Please",
  "Thank you",
  "I am in pain",
  "I need the toilet",
  "I am thirsty",
  "I am hungry",
  "I am tired",
  "I am cold",
  "I am hot",
  "Help me",
  "Call my family",
  "I do not understand",
  "Not yet",
  "Wait"
];

/* Country dialling for emergency services. Served with a visible caveat and an
 * override field; never presented as authoritative. */
export const EMERGENCY_NUMBERS = [
  { code: "MY", country: "Malaysia", number: "999" },
  { code: "SG", country: "Singapore", number: "995" },
  { code: "BN", country: "Brunei", number: "991" },
  { code: "ID", country: "Indonesia", number: "119" },
  { code: "TH", country: "Thailand", number: "1669" },
  { code: "PH", country: "Philippines", number: "911" },
  { code: "VN", country: "Vietnam", number: "115" },
  { code: "IN", country: "India", number: "112" },
  { code: "AU", country: "Australia", number: "000" },
  { code: "NZ", country: "New Zealand", number: "111" },
  { code: "GB", country: "United Kingdom", number: "999" },
  { code: "US", country: "United States", number: "911" }
];

export function emergencyNumberFor(code, override) {
  if (override && String(override).trim()) return String(override).trim();
  const row = EMERGENCY_NUMBERS.find((n) => n.code === code);
  return row ? row.number : "";
}

/* BE-FAST, in the order a bystander should check it. */
export const BEFAST = [
  { id: "balance", key: "bf_balance" },
  { id: "eyes", key: "bf_eyes" },
  { id: "face", key: "bf_face" },
  { id: "arm", key: "bf_arm" },
  { id: "speech", key: "bf_speech" },
  { id: "time", key: "bf_time" }
];
