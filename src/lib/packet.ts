import type { Donation, PacketUser } from "./types";
import {
  donationItemCount,
  donationUserValueTotal,
} from "./types";
import { computeAwarenessFlags, computeYearRollup, yearAwarenessSummary, type YearRollup } from "./flags";

export const PACKET_DISCLAIMER = `DISCLAIMER (private family records)

DonationFolio is a recordkeeper only. This packet is not tax advice, not legal advice, and not an IRS form.

• Fair market values shown here were set by you (the user). DonationFolio may show a thrift/resale range and a labeled source; you decide the recorded value.
• This packet does NOT state your charitable contribution deduction, tax savings, or refund impact.
• DonationFolio is NOT “IRS-approved.” We do not e-file, submit documents to the IRS, obtain appraisals, or complete/file Form 8283 (Section A or Section B).
• Confirm records and substantiation requirements with your tax professional. Rules depend on itemizing, AGI, floors/caps, and your facts.
• Form 8283 thresholds are shown as AWARENESS flags evaluated for the whole tax year (all trips). Discuss with your preparer; DonationFolio does not file.`;

export function packetDonations(donations: Donation[], taxYear: number): Donation[] {
  return donations
    .filter(
      (d) =>
        d.taxYear === taxYear &&
        (d.status === "active" || d.status === "excluded")
    )
    .sort((a, b) => (a.donatedAt < b.donatedAt ? -1 : 1));
}

export function formatMoney(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "";
  return (Math.round(n * 100) / 100).toFixed(2);
}

export function ackLabel(kind: Donation["ackKind"]): string {
  if (kind === "basic_receipt") return "basic_receipt";
  if (kind === "cwa_describe_property") return "cwa_describe_property";
  return "none";
}

export function conditionLabel(c: string): string {
  if (c === "good_used_or_better") return "good_used_or_better";
  if (c === "below_good") return "below_good";
  return "n_a";
}

/** One CSV row per item. */
export function buildPacketCsv(
  donations: Donation[],
  taxYear: number
): string {
  const rows = packetDonations(donations, taxYear);
  const rollup = computeYearRollup(rows, taxYear);
  const header = [
    "tax_year",
    "donation_id",
    "donated_at",
    "charity_name",
    "charity_ein",
    "donation_kind",
    "donation_status",
    "ack_kind",
    "item_id",
    "description",
    "category",
    "qty",
    "condition",
    "fmv_low",
    "fmv_high",
    "fmv_source",
    "user_value",
    "value_set_at",
    "value_method",
    "i_set_this_value",
    "excluded_appraisal",
    "photo_filenames",
    "flag_needs_receipt_list",
    "flag_needs_cwa",
    "flag_needs_8283_section_a",
    "flag_appraisal_block_section_b",
    "year_noncash_total",
    "year_similar_group_total",
  ];

  const lines = [header.join(",")];
  for (const d of rows) {
    const flags = computeAwarenessFlags(d, rollup);
    for (const it of d.items) {
      const cols = [
        taxYear,
        d.id,
        d.donatedAt,
        csvEscape(d.charityName),
        csvEscape(d.charityEin || ""),
        d.kind,
        d.status,
        ackLabel(d.ackKind),
        it.id,
        csvEscape(it.description),
        it.category,
        it.qty,
        conditionLabel(it.condition),
        formatMoney(it.fmvLow),
        formatMoney(it.fmvHigh),
        csvEscape(it.fmvSource || ""),
        it.excludedAppraisal ? "" : formatMoney(it.userValue),
        it.valueSetAt || "",
        it.valueMethod || "",
        it.iSetThisValue ? "true" : "false",
        it.excludedAppraisal ? "true" : "false",
        csvEscape(it.photoFilenames.join("|")),
        flags.needsReceiptList ? "true" : "false",
        flags.needsCwa ? "true" : "false",
        flags.needs8283SectionA ? "true" : "false",
        flags.appraisalBlockSectionB || it.excludedAppraisal ? "true" : "false",
        formatMoney(rollup.noncashTotal),
        it.category === "cash"
          ? ""
          : formatMoney(rollup.groups.find((g) => g.category === it.category)?.total ?? 0),
      ];
      lines.push(cols.join(","));
    }
  }
  return lines.join("\n") + "\n";
}

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export interface PacketSummary {
  taxYear: number;
  user: PacketUser;
  generatedAt: string;
  donations: Donation[];
  donationCount: number;
  itemCount: number;
  userSetFmvTotal: number;
  awareness: ReturnType<typeof yearAwarenessSummary>;
  rollup: YearRollup;
}

export function buildPacketSummary(
  user: PacketUser,
  donations: Donation[],
  taxYear: number
): PacketSummary {
  const list = packetDonations(donations, taxYear);
  const rollup = computeYearRollup(list, taxYear);
  const itemCount = list.reduce((n, d) => n + donationItemCount(d), 0);
  const userSetFmvTotal = list.reduce((n, d) => n + donationUserValueTotal(d), 0);
  return {
    taxYear,
    user,
    generatedAt: new Date().toISOString(),
    donations: list,
    donationCount: list.length,
    itemCount,
    userSetFmvTotal,
    awareness: yearAwarenessSummary(list, rollup),
    rollup,
  };
}

export const AWARENESS_WORKSHEET_ROWS = [
  {
    tier: "Under $250",
    awareness:
      "Basic charity receipt (date, location, name) + your written item list + FMV at thrift/resale (you set). Soft helper only.",
    productNote: "Flag: needs_receipt_list when ack missing.",
  },
  {
    tier: "$250–$500 · CWA",
    awareness:
      "Contemporaneous written acknowledgment (CWA) that explicitly describes the property + keep how-you-valued records. Soft helper only.",
    productNote: "Flag: needs_cwa when CWA missing.",
  },
  {
    tier: "Over $500 up to $5,000 · 8283 Section A",
    awareness:
      "Year total of noncash gifts over $500 (all trips combined) -> Form 8283 Section A awareness — discuss with preparer. DonationFolio does NOT file Form 8283.",
    productNote: "Flag: needs_8283_section_a (awareness only).",
  },
  {
    tier: "Over $5,000 · appraisal / Section B + Part V",
    awareness:
      "A group of similar items over $5,000 for the year (all trips combined) -> qualified appraisal + Form 8283 Section B + donee Part V awareness. Discuss with preparer. DonationFolio does not obtain appraisals or donee signatures.",
    productNote: "Flag: appraisal_block_section_b (hard wall / excluded).",
  },
] as const;
