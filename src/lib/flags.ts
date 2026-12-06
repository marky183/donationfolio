import type { Donation, DonationItem, ItemCategory, AwarenessFlags } from "./types";
import { donationUserValueTotal } from "./types";

/**
 * Four-tier AWARENESS flags (not tax advice; discuss with your preparer; we don't file).
 *
 * Phase 2 (2026-10-19): Form 8283 thresholds are evaluated per household per TAX YEAR,
 * across all trips, not per donation:
 *  - Section A awareness: the year's total noncash user-set value is over $500.
 *  - Appraisal / Section B / donee Part V wall: a group of similar items (same category)
 *    totals over $5,000 for the year, or an item was excluded via the wall.
 * The $250 receipt/CWA tiers stay per contribution (per donation).
 */

export const SECTION_A_THRESHOLD = 500;
export const SECTION_B_THRESHOLD = 5000;

export interface SimilarGroup {
  category: Exclude<ItemCategory, "cash">;
  total: number;
  itemCount: number;
  donationIds: string[];
  overWall: boolean;
  excludedItems: number;
}

export interface YearRollup {
  taxYear: number;
  /** Sum of user-set values of non-cash items in active/excluded donations. */
  noncashTotal: number;
  sectionA: boolean;
  groups: SimilarGroup[];
  wallCategories: string[];
  wall: boolean;
}

function counts(d: Donation): boolean {
  return d.status === "active" || d.status === "excluded";
}

function isNoncashItem(it: DonationItem): boolean {
  return it.category !== "cash";
}

export function computeYearRollup(donations: Donation[], taxYear: number): YearRollup {
  const groups = new Map<string, SimilarGroup>();
  let noncashTotal = 0;
  for (const d of donations) {
    if (d.taxYear !== taxYear || !counts(d)) continue;
    for (const it of d.items) {
      if (!isNoncashItem(it)) continue;
      const cat = it.category as Exclude<ItemCategory, "cash">;
      let g = groups.get(cat);
      if (!g) {
        g = { category: cat, total: 0, itemCount: 0, donationIds: [], overWall: false, excludedItems: 0 };
        groups.set(cat, g);
      }
      if (!g.donationIds.includes(d.id)) g.donationIds.push(d.id);
      g.itemCount += it.qty || 1;
      if (it.excludedAppraisal) {
        g.excludedItems += 1;
        continue;
      }
      const v = Number(it.userValue) || 0;
      g.total += v;
      noncashTotal += v;
    }
  }
  const list = Array.from(groups.values()).map((g) => ({
    ...g,
    total: Math.round(g.total * 100) / 100,
    overWall: g.total > SECTION_B_THRESHOLD || g.excludedItems > 0,
  }));
  list.sort((a, b) => b.total - a.total);
  const wallCategories = list.filter((g) => g.overWall).map((g) => g.category);
  return {
    taxYear,
    noncashTotal: Math.round(noncashTotal * 100) / 100,
    sectionA: noncashTotal > SECTION_A_THRESHOLD,
    groups: list,
    wallCategories,
    wall: wallCategories.length > 0,
  };
}

/** Per-donation flags, using the year-level rollup for the 8283 / appraisal tiers. */
export function computeAwarenessFlags(donation: Donation, rollup?: YearRollup | null): AwarenessFlags {
  const total = donationUserValueTotal(donation);
  const noncashItems = donation.items.filter(isNoncashItem);
  const hasNoncash = noncashItems.length > 0;
  const yr = rollup && rollup.taxYear === donation.taxYear ? rollup : null;

  const inWall =
    hasNoncash &&
    (noncashItems.some((it) => it.excludedAppraisal) ||
      (yr
        ? noncashItems.some((it) => yr.wallCategories.includes(it.category))
        : total > SECTION_B_THRESHOLD));

  const sectionA =
    hasNoncash &&
    (yr ? yr.sectionA : total > SECTION_A_THRESHOLD) &&
    // items not already covered by the wall still belong on Section A
    noncashItems.some((it) => !it.excludedAppraisal && !(yr?.wallCategories.includes(it.category) ?? false));

  return {
    needsReceiptList: total < 250 && donation.ackKind === "none",
    needsCwa: total >= 250 && donation.ackKind !== "cwa_describe_property",
    needs8283SectionA: sectionA,
    appraisalBlockSectionB: inWall,
  };
}

export function yearAwarenessSummary(donations: Donation[], rollup?: YearRollup | null) {
  let missingReceipt = 0;
  let missingCwa = 0;
  let sectionA = 0;
  let appraisalExcluded = 0;
  for (const d of donations) {
    if (!counts(d)) continue;
    const f = computeAwarenessFlags(d, rollup);
    if (f.needsReceiptList) missingReceipt += 1;
    if (f.needsCwa) missingCwa += 1;
    if (f.needs8283SectionA) sectionA += 1;
    if (f.appraisalBlockSectionB) appraisalExcluded += 1;
  }
  return {
    missingReceipt,
    missingCwa,
    sectionA,
    appraisalExcluded,
    yearNoncashTotal: rollup?.noncashTotal ?? null,
    yearSectionA: rollup?.sectionA ?? false,
    wallCategories: rollup?.wallCategories ?? [],
  };
}

export function flagLabel(d: Donation, rollup?: YearRollup | null): string {
  const f = computeAwarenessFlags(d, rollup);
  if (f.appraisalBlockSectionB) return "appraisal wall";
  if (f.needs8283SectionA) return "§A awareness";
  if (f.needsCwa) return "needs CWA";
  if (f.needsReceiptList) return "needs receipt";
  if (d.ackKind === "cwa_describe_property") return "CWA on file";
  if (d.ackKind === "basic_receipt") return "receipt on file";
  return "OK";
}
