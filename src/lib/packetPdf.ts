import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import type { PacketSummary } from "./packet";
import {
  PACKET_DISCLAIMER,
  AWARENESS_WORKSHEET_ROWS,
  formatMoney,
  ackLabel,
} from "./packet";
import { computeAwarenessFlags } from "./flags";
import { donationUserValueTotal } from "./types";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = 36;

function money(n: number | null | undefined): string {
  const s = formatMoney(n);
  return s ? `$${s}` : "—";
}

function denverStamp(iso: string): string {
  try {
    return (
      new Date(iso).toLocaleString("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " MT"
    );
  } catch {
    return iso;
  }
}

class PdfWriter {
  doc: PDFDocument;
  page!: PDFPage;
  font!: PDFFont;
  bold!: PDFFont;
  y = 0;
  pageNum = 0;

  constructor(doc: PDFDocument, font: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.font = font;
    this.bold = bold;
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pageNum += 1;
    this.y = PAGE_H - MARGIN;
    this.drawFooter();
  }

  drawFooter() {
    const text =
      "DonationFolio · recordkeeper · not tax advice · we do not file 8283";
    const size = 8;
    const tw = this.font.widthOfTextAtSize(text, size);
    this.page.drawText(text, {
      x: (PAGE_W - tw) / 2,
      y: FOOTER_Y,
      size,
      font: this.font,
      color: rgb(0.47, 0.44, 0.42),
    });
  }

  ensure(space: number) {
    if (this.y - space < FOOTER_Y + 24) this.newPage();
  }

  wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
    const words = text.replace(/\r/g, "").split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const trial = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
        cur = trial;
      } else {
        if (cur) lines.push(cur);
        // hard-break very long tokens
        if (font.widthOfTextAtSize(w, size) > maxWidth) {
          let chunk = "";
          for (const ch of w) {
            const t2 = chunk + ch;
            if (font.widthOfTextAtSize(t2, size) > maxWidth) {
              if (chunk) lines.push(chunk);
              chunk = ch;
            } else chunk = t2;
          }
          cur = chunk;
        } else {
          cur = w;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }

  text(
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      gap?: number;
      indent?: number;
    } = {}
  ) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const color = opts.color ?? rgb(0, 0, 0);
    const indent = opts.indent ?? 0;
    const gap = opts.gap ?? 3;
    const lines = this.wrap(text, font, size, CONTENT_W - indent);
    for (const line of lines) {
      this.ensure(size + gap);
      this.page.drawText(line, {
        x: MARGIN + indent,
        y: this.y - size,
        size,
        font,
        color,
      });
      this.y -= size + gap;
    }
  }

  space(n = 8) {
    this.ensure(n);
    this.y -= n;
  }

  /** Multi-line block preserving intentional newlines (disclaimer). */
  block(text: string, size = 10) {
    for (const para of text.split("\n")) {
      if (!para.trim()) {
        this.space(6);
        continue;
      }
      this.text(para, { size });
    }
  }
}

/** Build PDF packet bytes (v0) with pdf-lib. */
export async function buildPacketPdf(summary: PacketSummary): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`DonationFolio packet ${summary.taxYear}`);
  doc.setAuthor("DonationFolio");
  doc.setSubject("Charitable gift records — user-set FMV (not tax advice)");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new PdfWriter(doc, font, bold);

  // Cover
  w.text("DonationFolio", { size: 22, bold: true });
  w.space(4);
  w.text(`Year-end packet · Tax year ${summary.taxYear}`, { size: 14 });
  w.space(10);
  w.text(`Prepared for: ${summary.user.displayName} (${summary.user.householdName} household)`, { size: 11 });
  w.text(`Generated: ${denverStamp(summary.generatedAt)}`, { size: 11 });
  w.space(8);
  w.text(
    "This packet lists gifts you recorded and values you set. It is not a deduction calculation and not an IRS filing.",
    { size: 10, color: rgb(0.27, 0.25, 0.24) }
  );
  w.space(12);
  w.text("Summary", { size: 13, bold: true });
  w.text(`Donations (active/excluded): ${summary.donationCount}`, { size: 11 });
  w.text(`Items: ${summary.itemCount}`, { size: 11 });
  w.text(
    `Total user-set FMV (NOT a deduction): ${money(summary.userSetFmvTotal)}`,
    { size: 11 }
  );
  w.space(4);
  w.text(
    `Awareness flags — missing receipt/list: ${summary.awareness.missingReceipt}; missing CWA: ${summary.awareness.missingCwa}; §A awareness: ${summary.awareness.sectionA}; appraisal excluded: ${summary.awareness.appraisalExcluded}`,
    { size: 9, color: rgb(0.47, 0.44, 0.42) }
  );

  w.space(8);
  w.text("Tax-year totals (all trips combined) — awareness only", { size: 12, bold: true });
  w.text(
    `Noncash user-set total for ${summary.taxYear}: ${money(summary.rollup.noncashTotal)} -> Form 8283 Section A awareness: ${
      summary.rollup.sectionA ? "YES (over $500)" : "no"
    }`,
    { size: 10 }
  );
  for (const g of summary.rollup.groups) {
    w.text(
      `Similar items · ${g.category}: ${money(g.total)} across ${g.donationIds.length} trip(s)${
        g.overWall ? " -> APPRAISAL / Section B / donee Part V wall (over $5,000 or excluded)" : ""
      }`,
      { size: 9, indent: 10 }
    );
  }
  w.text("Discuss with your preparer. DonationFolio does not file Form 8283.", {
    size: 8,
    color: rgb(0.47, 0.44, 0.42),
  });

  // Disclaimer
  w.newPage();
  w.text("1. Disclaimer", { size: 14, bold: true });
  w.space(8);
  w.block(PACKET_DISCLAIMER, 10);

  // Donations
  w.newPage();
  w.text("2. Donations & items", { size: 14, bold: true });
  w.space(4);
  w.text(
    "User-set values only. FMV range + source are informational. Excluded / appraisal-wall items are marked and not summed into user-set FMV total.",
    { size: 9, color: rgb(0.34, 0.33, 0.31) }
  );
  w.space(10);

  if (summary.donations.length === 0) {
    w.text("No active or excluded donations for this tax year.", { size: 11 });
  }

  for (const d of summary.donations) {
    const flags = computeAwarenessFlags(d, summary.rollup);
    w.ensure(90);
    w.text(
      `${d.donatedAt} · ${d.charityName || "Unnamed charity"} · ${d.kind}`,
      { size: 11, bold: true }
    );
    w.text(
      `Status: ${d.status} · Ack: ${ackLabel(d.ackKind)} · User-set FMV: ${money(
        donationUserValueTotal(d)
      )} · EIN: ${d.charityEin || "—"}`,
      { size: 9 }
    );
    w.text(
      `Flags: receipt/list=${flags.needsReceiptList ? "Y" : "n"}; CWA=${
        flags.needsCwa ? "Y" : "n"
      }; 8283§A awareness=${flags.needs8283SectionA ? "Y" : "n"}; appraisal wall=${
        flags.appraisalBlockSectionB ? "Y" : "n"
      }`,
      { size: 8, color: rgb(0.34, 0.33, 0.31) }
    );
    if (d.notes) w.text(`Notes: ${d.notes}`, { size: 9 });
    w.space(4);

    for (const it of d.items) {
      w.ensure(70);
      const excluded = it.excludedAppraisal ? " [EXCLUDED — needs appraisal]" : "";
      w.text(`• ${it.description || "(no description)"}${excluded}`, {
        size: 9,
        bold: true,
      });
      w.text(
        `Category: ${it.category} · Qty: ${it.qty} · Condition: ${it.condition}`,
        { size: 8, indent: 10 }
      );
      w.text(
        `FMV range: ${money(it.fmvLow)}–${money(it.fmvHigh)} · Source: ${
          it.fmvSource || "—"
        }`,
        { size: 8, indent: 10 }
      );
      w.text(
        `Your value: ${
          it.excludedAppraisal ? "excluded" : money(it.userValue)
        } · I set this value: ${it.iSetThisValue ? "yes" : "no"}` +
          (it.valueSetAt ? ` · at ${denverStamp(it.valueSetAt)}` : ""),
        { size: 8, indent: 10 }
      );
      if (it.photoFilenames.length) {
        w.text(`Photos on file: ${it.photoFilenames.join(", ")}`, {
          size: 8,
          indent: 10,
        });
      } else {
        w.text("Photos on file: none", {
          size: 8,
          indent: 10,
          color: rgb(0.66, 0.64, 0.62),
        });
      }
      w.space(4);
    }
    w.space(8);
  }

  // Awareness worksheet
  w.newPage();
  w.text("3. Compliance awareness worksheet (CPA-facing)", {
    size: 14,
    bold: true,
  });
  w.space(4);
  w.text(
    "DRAFT soft helper language (awareness tiers). Discuss with preparer. DonationFolio does not file Form 8283, give tax advice, or claim IRS approval.",
    { size: 9, color: rgb(0.34, 0.33, 0.31) }
  );
  w.space(10);

  const j = summary.awareness;
  const counts = [
    `${j.missingReceipt} gift(s) flagged missing basic receipt + item list`,
    `${j.missingCwa} gift(s) flagged missing CWA (describe property)`,
    `${j.sectionA} gift(s) with Form 8283 Section A awareness (year noncash total ${money(summary.rollup.noncashTotal)})`,
    `${j.appraisalExcluded} gift(s) in appraisal wall${summary.rollup.wallCategories.length ? ` (groups: ${summary.rollup.wallCategories.join(", ")})` : ""}`,
  ];

  AWARENESS_WORKSHEET_ROWS.forEach((row, i) => {
    w.ensure(80);
    w.text(`${i + 1}. ${row.tier}`, { size: 11, bold: true });
    w.text(row.awareness, { size: 9 });
    w.text(`Product: ${row.productNote}`, {
      size: 8,
      color: rgb(0.34, 0.33, 0.31),
    });
    w.text(`This packet: ${counts[i]}`, {
      size: 8,
      color: rgb(0.34, 0.33, 0.31),
    });
    w.space(8);
  });

  w.space(6);
  w.text(
    "Optional references (links only, not advice): IRS Publication 526, Publication 561, Form 8283 instructions. Confirm current guidance with your tax professional.",
    { size: 9, color: rgb(0.27, 0.25, 0.24) }
  );
  w.space(14);
  w.text("End of packet", { size: 11, bold: true });
  w.text(
    "CSV companion export is available from the Packet screen for accountant import. TXF deferred until mapping is clean.",
    { size: 9 }
  );

  return doc.save();
}
