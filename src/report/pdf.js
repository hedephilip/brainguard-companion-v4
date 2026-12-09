/* BrainGuard Companion — PDF report writer.
 *
 * Writes a real PDF (1.4, base-14 Helvetica) by hand: no library, no network, no
 * build step. The report is the artefact a clinician receives, so it has to be a
 * file that opens in any reader rather than a print dialog.
 *
 * The layout engine is deliberately small: paragraphs, headings, rules and
 * tables, with automatic pagination and a footer on every page.
 */

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;

const FONT = { regular: "F1", bold: "F2", italic: "F3" };

/* WinAnsi-safe: base-14 fonts cannot render arbitrary Unicode, so anything
 * outside Latin-1 is transliterated rather than silently dropped. */
function pdfSafe(text) {
  return String(text == null ? "" : text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00b0/g, " deg")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/[^\x20-\x7E]/g, "");
}

function escapeText(text) {
  return pdfSafe(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function measure(text, size, bold) {
  return pdfSafe(text).length * size * (bold ? 0.56 : 0.5);
}

function wrap(text, size, bold, maxWidth) {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, size, bold) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

class Doc {
  constructor({ title, footer }) {
    this.title = title || "";
    this.footer = footer || [];
    this.pages = [];
    this.images = [];
    this.newPage();
  }

  newPage() {
    this.ops = [];
    this.y = PAGE.height - MARGIN;
    this.pages.push(this.ops);
  }

  ensure(height) {
    if (this.y - height < MARGIN + 24) {
      this.drawFooter();
      this.newPage();
    }
  }

  line(text, { size = 10, bold = false, italic = false, colour = "0 0 0", gap = 1.35, indent = 0 } = {}) {
    const font = bold ? FONT.bold : italic ? FONT.italic : FONT.regular;
    const height = size * gap;
    for (const piece of wrap(text, size, bold, CONTENT_WIDTH - indent)) {
      this.ensure(height);
      this.ops.push(
        `BT /${font} ${size} Tf ${colour} rg 1 0 0 1 ${(MARGIN + indent).toFixed(2)} ${this.y.toFixed(2)} Tm (${escapeText(piece)}) Tj ET`
      );
      this.y -= height;
    }
  }

  /* Embed a JPEG as a page image. Kept deliberately narrow: only JPEG data
   * URLs, because that is exactly what the camera produces and DCTDecode can
   * carry it without re-encoding. Anything else is ignored rather than
   * silently producing a corrupt file. */
  photo(dataUrl, { maxWidth = 220, caption = "" } = {}) {
    const parsed = decodeJpeg(dataUrl);
    if (!parsed) return false;

    const scale = Math.min(1, maxWidth / parsed.width);
    const width = parsed.width * scale;
    const height = parsed.height * scale;

    this.ensure(height + (caption ? 16 : 8));
    const name = `Im${this.images.length + 1}`;
    this.images.push({ name, data: parsed.data, width: parsed.width, height: parsed.height });

    const y = this.y - height;
    this.ops.push(
      `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${MARGIN.toFixed(2)} ${y.toFixed(2)} cm /${name} Do Q`
    );
    this.ops.push(
      `0.7 0.73 0.75 RG 0.6 w ${MARGIN.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`
    );
    this.y = y - 8;
    if (caption) this.line(caption, { size: 7.5, colour: "0.35 0.38 0.4" });
    return true;
  }

  heading(text, size = 13) {
    this.ensure(size * 2.6);
    this.y -= 6;
    this.line(text, { size, bold: true });
    this.rule();
  }

  rule(colour = "0.75 0.78 0.8") {
    this.ensure(6);
    this.y -= 2;
    this.ops.push(
      `${colour} RG 0.6 w ${MARGIN} ${this.y.toFixed(2)} m ${(PAGE.width - MARGIN).toFixed(2)} ${this.y.toFixed(2)} l S`
    );
    this.y -= 6;
  }

  space(height = 6) {
    this.y -= height;
  }

  table(columns, rows) {
    const size = 8.5;
    const rowHeight = 14;
    const startX = MARGIN;
    const totalWeight = columns.reduce((sum, c) => sum + (c.weight || 1), 0);
    const widths = columns.map((c) => ((c.weight || 1) / totalWeight) * CONTENT_WIDTH);

    const drawRow = (cells, bold) => {
      this.ensure(rowHeight);
      let x = startX;
      cells.forEach((cell, index) => {
        const font = bold ? FONT.bold : FONT.regular;
        const text = pdfSafe(String(cell == null ? "" : cell)).slice(0, 120);
        const max = widths[index] - 8;
        const clipped = measure(text, size, bold) > max ? text.slice(0, Math.max(3, Math.floor(max / (size * 0.5)))) : text;
        this.ops.push(
          `BT /${font} ${size} Tf ${bold ? "0.1 0.1 0.1" : "0 0 0"} rg 1 0 0 1 ${(x + 4).toFixed(2)} ${(this.y - 10).toFixed(2)} Tm (${escapeText(clipped)}) Tj ET`
        );
        x += widths[index];
      });
      this.y -= rowHeight;
    };

    drawRow(columns.map((c) => c.label), true);
    this.ops.push(
      `0.8 0.82 0.84 RG 0.5 w ${MARGIN} ${this.y.toFixed(2)} m ${(PAGE.width - MARGIN).toFixed(2)} ${this.y.toFixed(2)} l S`
    );
    for (const row of rows) drawRow(row, false);
    this.space(4);
  }

  drawFooter() {
    const y = MARGIN - 14;
    this.ops.push(
      `0.72 0.75 0.77 RG 0.5 w ${MARGIN} ${(y + 10).toFixed(2)} m ${(PAGE.width - MARGIN).toFixed(2)} ${(y + 10).toFixed(2)} l S`
    );
    const pageLabel = `Page ${this.pages.length}`;
    /* Reserve the right-hand label first, then trim the left text into what is
     * left, so the fingerprint cannot collide with the page number. */
    const pageWidth = measure(pageLabel, 7);
    const room = PAGE.width - MARGIN * 2 - pageWidth - 18;
    let left = this.footer.join("  |  ");
    if (measure(left, 7) > room) {
      let cut = left;
      while (cut.length > 4 && measure(`${cut}...`, 7) > room) cut = cut.slice(0, -1);
      left = `${cut.trimEnd()}...`;
    }
    this.ops.push(
      `BT /${FONT.regular} 7 Tf 0.35 0.38 0.4 rg 1 0 0 1 ${MARGIN} ${y.toFixed(2)} Tm (${escapeText(left)}) Tj ET`
    );
    this.ops.push(
      `BT /${FONT.regular} 7 Tf 0.35 0.38 0.4 rg 1 0 0 1 ${(PAGE.width - MARGIN - measure(pageLabel, 7)).toFixed(2)} ${y.toFixed(2)} Tm (${escapeText(pageLabel)}) Tj ET`
    );
  }

  finish() {
    this.drawFooter();
    return { contents: this.pages.map((ops) => ops.join("\n")), images: this.images };
  }
}

function assemble({ contents, images = [] }, { title }) {
  const objects = [];
  const alloc = (body) => {
    objects.push(body);
    return objects.length;
  };

  const allocImage = (image) =>
    alloc(
      "<< /Type /XObject /Subtype /Image /Width " +
        image.width +
        " /Height " +
        image.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        image.data.length +
        " >>\nstream\n" +
        image.data +
        "\nendstream"
    );

  const catalogNum = alloc("<< /Type /Catalog /Pages 2 0 R >>");
  const pagesNum = alloc("PAGES_SLOT");
  const fontRegular = alloc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const fontBold = alloc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const fontItalic = alloc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>");
  const infoNum = alloc(
    `<< /Title (${escapeText(title)}) /Producer (BrainGuard Companion) /Creator (BrainGuard Companion) >>`
  );

  void fontItalic;

  const imageDict = images
    .map((image) => `/${image.name} ${allocImage(image)} 0 R`)
    .join(" ");

  const pageNums = [];
  const contentNums = [];

  for (const stream of contents) {
    const contentNum = alloc(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    contentNums.push(contentNum);
    const pageNum = alloc("PAGE_SLOT");
    pageNums.push(pageNum);
  }

  objects[pagesNum - 1] = `<< /Type /Pages /Kids [${pageNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageNums.length} >>`;

  pageNums.forEach((num, index) => {
    objects[num - 1] =
      `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${PAGE.width.toFixed(2)} ${PAGE.height.toFixed(2)}] ` +
      `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontItalic} 0 R >>` +
      (imageDict ? ` /XObject << ${imageDict} >>` : "") +
      ` >> ` +
      `/Contents ${contentNums[index]} 0 R >>`;
  });

  let output = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    output += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogNum} 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(output.length);
  for (let i = 0; i < output.length; i += 1) bytes[i] = output.charCodeAt(i) & 0xff;
  return bytes;
}

/* ------------------------------------------------------------- report body */

export function clinicalReportModel({
  t,
  profile = {},
  summary = {},
  insights: flags = [],
  sessions = [],
  checks = [],
  captures = [],
  fingerprint = "",
  ruleset = "",
  generatedAt = new Date(),
  options = {}
}) {
  const opts = Object.assign(
    { includeDomains: true, includeFactors: true, includeFlags: true, includeChecks: true, includeSensors: true },
    options
  );

  /* One ordered document description, consumed by both outputs. The PDF writer
   * and the print view render the same blocks, so a section that is switched
   * off disappears from paper as well as from the download. */
  const blocks = [];
  const line = (text, lineOpts = {}) => blocks.push({ kind: "line", text, opts: lineOpts });
  const heading = (text, size) => blocks.push({ kind: "heading", text, size });
  const table = (columns, rows) => blocks.push({ kind: "table", columns, rows });
  const space = (height) => blocks.push({ kind: "space", height });

  line(t("rep_title"), { size: 17, bold: true });
  line(
    `${t("rep_generated")}: ${generatedAt.toISOString().slice(0, 16).replace("T", " ")}   |   ${t("rep_ruleset")}: ${ruleset}`,
    { size: 8, colour: "0.3 0.33 0.35" }
  );
  space(4);
  blocks.push({ kind: "rule", colour: "0.75 0.78 0.8" });

  /* Headline */
  const index = summary.index;
  const coverage = Math.round((summary.coverage || 0) * 100);
  line(
    `${t("t_index")}: ${index == null ? "-" : Math.round(index)}/100      ${t("t_coverage", { p: coverage })}${summary.partial ? `   (${t("t_partial_badge")})` : ""}`,
    { size: 12, bold: true }
  );
  line(
    `${t("ob_age")}: ${profile.ageBand || "-"}   |   ${t("ob_sex")}: ${profile.sex || "-"}   |   ${t("ob_country")}: ${profile.country || "-"}`,
    { size: 8.5, colour: "0.3 0.33 0.35" }
  );
  space(6);

  /* Domains */
  if (opts.includeDomains) {
    const domainLabels = { heart: t("d_heart"), sleep: t("d_sleep"), mind: t("d_mind"), senses: t("d_senses"), motion: t("d_motion") };
    const domainRows = Object.keys(domainLabels).map((key) => {
      const row = summary.domains ? summary.domains[key] : null;
      const value = row && row.value != null ? Math.round(row.value) : "-";
      const cover = row && row.coverage != null ? `${Math.round(row.coverage * 100)}%` : "-";
      return [domainLabels[key], String(value), cover];
    });
    heading(t("rep_domains"));
    table(
      [{ label: t("t_domains"), weight: 2 }, { label: t("t_index"), weight: 1 }, { label: t("t_coverage_head"), weight: 1 }],
      domainRows
    );
  }

  /* Factors */
  if (opts.includeFactors) {
    const factorLabels = {
      sleep: t("f_sleep"), stress: t("f_stress"), mood: t("f_mood"), move: t("f_move"), bp: t("f_bp"),
      smoke: t("f_smoke"), alcohol: t("f_alcohol"), diet: t("f_diet"), connect: t("f_connect"),
      hear: t("f_hear"), vision: t("f_vision"), mind: t("f_mind")
    };
    const factorRows = Object.keys(factorLabels).map((key) => {
      const entry = summary.factors ? summary.factors[key] : null;
      return [factorLabels[key], entry && entry.value != null ? String(entry.value) : "-", entry && entry.n ? String(entry.n) : "0"];
    });
    heading(t("rep_factors"));
    table(
      [{ label: t("t_factors"), weight: 2 }, { label: "0-100", weight: 1 }, { label: "n", weight: 1 }],
      factorRows
    );
  }

  /* Flags */
  if (opts.includeFlags) {
    heading(t("rep_flags"));
    if (!flags.length) {
      line(t("check_reason_none"), { size: 9, colour: "0.3 0.33 0.35" });
    } else {
      for (const item of flags.slice(0, 8)) {
        const level = t(`level_${item.sev === "urgent" ? "emergency" : item.sev === "act" ? "urgent" : "routine"}`);
        const reasonList = (item.reasons || []).length
          ? item.reasons.map((r) => (typeof r === "string" ? t(r) : t(r.key, r.vars))).join("; ")
          : "";
        line(`[${level}] ${t(item.titleKey, item.vars)}`, { size: 9.5, bold: true });
        if (reasonList) line(reasonList, { size: 8.5, colour: "0.25 0.28 0.3", indent: 10 });
        const prov = item.prov || {};
        line(
          `${prov.basis || "-"}  |  ${prov.threshold || "-"}  |  ${prov.rulesetVersion || ""}${prov.verified ? "" : "  |  unverified citation"}`,
          { size: 7.5, colour: "0.45 0.47 0.49", indent: 10 }
        );
      }
    }
    space(4);
  }

  /* Escalation checks */
  if (opts.includeChecks && checks.length) {
    heading(t("rep_checks"));
    const rows = checks
      .slice(-6)
      .reverse()
      .map((c) => [
        new Date(c.ts).toISOString().slice(0, 10),
        c.condition,
        c.level,
        (c.reasons || []).map((r) => (typeof r === "string" ? t(r) : t(r.key, r.vars))).join("; ").slice(0, 90)
      ]);
    table(
      [
        { label: t("cl_when"), weight: 1 },
        { label: t("cl_condition"), weight: 1.2 },
        { label: t("cl_level"), weight: 1 },
        { label: t("cl_reasons"), weight: 3 }
      ],
      rows
    );
  }

  /* Sensors */
  if (opts.includeSensors) {
    heading(t("rep_sensors"));
    if (!sessions.length) {
      line(t("sensor_none"), { size: 9, colour: "0.3 0.33 0.35" });
    } else {
      const rows = sessions.slice(-6).map((s) => [
        new Date(s.ts).toISOString().slice(0, 10),
        s.metrics.tapRate != null ? String(s.metrics.tapRate) : "-",
        s.metrics.swayRms != null ? String(s.metrics.swayRms) : "-",
        s.metrics.rtMedian != null ? String(s.metrics.rtMedian) : "-",
        s.metrics.f0Sd != null ? String(s.metrics.f0Sd) : "-"
      ]);
      table(
        [
          { label: t("cl_when"), weight: 1 },
          { label: t("m_tap_rate"), weight: 1 },
          { label: t("m_sway"), weight: 1 },
          { label: t("m_rt"), weight: 1 },
          { label: t("m_f0"), weight: 1 }
        ],
        rows
      );
      line(t("tr_baseline_needed"), { size: 8, colour: "0.35 0.38 0.4" });
    }
  }

  /* Reading notes */
  space(8);
  heading(t("rep_disclaimer_head"), 11);
  line(t("rep_disclaimer_body"), { size: 8.5, colour: "0.2 0.23 0.25" });
  line(t("rep_coverage_note"), { size: 8.5, colour: "0.2 0.23 0.25" });
  line(t("rep_not_medical"), { size: 8.5, bold: true, colour: "0.35 0.1 0.1" });

  /* Camera captures: what was photographed, what the person reported seeing,
   * and whether the flash was used (which shifts colour). The app records here;
   * it does not name a finding. */
  if (captures.length) {
    heading(t("rep_captures_head"), 11);
    table(
      [
        { label: t("rep_col_date"), weight: 1 },
        { label: t("rep_col_region"), weight: 1.2 },
        { label: t("rep_col_signs"), weight: 3 },
        { label: t("rep_col_level"), weight: 1 },
        { label: t("rep_col_flash"), weight: 1 }
      ],
      captures.slice(-8).map((entry) => [
        new Date(entry.ts || Date.now()).toISOString().slice(0, 10),
        t(`cap_t_${entry.region || "skin"}`),
        (entry.signs || []).map((id) => t(`cap_sign_${id}`)).join("; ") || t("cap_not_assessed"),
        t(`level_${entry.level || "routine"}`),
        entry.flash ? t("rep_flash_yes") : t("rep_flash_no")
      ])
    );
  }

  return blocks;
}

export function buildClinicalReport(spec) {
  const { t, fingerprint = "" } = spec;
  const doc = new Doc({
    title: t("rep_title"),
    footer: [t("app_name"), fingerprint ? `${t("rep_fingerprint")}: ${fingerprint}` : ""]
  });

  for (const block of clinicalReportModel(spec)) {
    if (block.kind === "line") doc.line(block.text, block.opts);
    else if (block.kind === "heading") doc.heading(block.text, block.size);
    else if (block.kind === "table") doc.table(block.columns, block.rows);
    else if (block.kind === "rule") doc.rule(block.colour);
    else if (block.kind === "space") doc.space(block.height);
  }

  /* The trauma photo is evidence, not a diagnosis: it is placed with a caption
   * saying so, and silently skipped when the data is not a readable JPEG. */
  if (spec.photo) {
    doc.heading(t("rep_photo_head"), 11);
    doc.photo(spec.photo, { caption: t("rep_photo_caption") });
  }

  const built = doc.finish();
  return { bytes: assemble(built, { title: t("rep_title") }), pages: built.contents.length };
}

export function toBlob(bytes) {
  return new Blob([bytes], { type: "application/pdf" });
}

export function downloadBytes(bytes, filename) {
  const blob = toBlob(bytes);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* Exported so the submission builder can reuse the same layout engine. */
export { Doc, assemble };

/* ------------------------------------------------------------------ images */

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64ToBinary(base64) {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < base64.length; i += 1) {
    const char = base64[i];
    if (char === "=") break;
    const value = B64.indexOf(char);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

/* Reads the JPEG frame header for the real pixel size, so the image is placed
 * at its true aspect ratio instead of a guess. */
function jpegSize(binary) {
  let i = 2;
  while (i < binary.length - 9) {
    if (binary.charCodeAt(i) !== 0xff) {
      i += 1;
      continue;
    }
    const marker = binary.charCodeAt(i + 1);
    const length = (binary.charCodeAt(i + 2) << 8) | binary.charCodeAt(i + 3);
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      const height = (binary.charCodeAt(i + 5) << 8) | binary.charCodeAt(i + 6);
      const width = (binary.charCodeAt(i + 7) << 8) | binary.charCodeAt(i + 8);
      return { width, height };
    }
    if (length <= 0) break;
    i += 2 + length;
  }
  return null;
}

export function decodeJpeg(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/jpeg;base64,")) return null;
  const binary = base64ToBinary(dataUrl.slice("data:image/jpeg;base64,".length));
  if (!binary) return null;
  const size = jpegSize(binary);
  if (!size || !size.width || !size.height) return null;
  return { data: binary, width: size.width, height: size.height };
}
