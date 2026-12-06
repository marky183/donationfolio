import type { FmvSuggestion, ItemCategory } from "./types";

/**
 * Stub thrift-style FMV ranges for closed beta.
 * Labeled source string only — NOT tax advice, NOT IRS-approved.
 * User must set/accept their own value.
 */
const THRIFT_GUIDE_2026 = "Stub thrift guide 2026 (beta — not tax advice)";

const RANGES: Record<Exclude<ItemCategory, "cash">, FmvSuggestion> = {
  clothing: { low: 3, high: 15, source: THRIFT_GUIDE_2026 },
  household: { low: 5, high: 25, source: THRIFT_GUIDE_2026 },
  furniture: { low: 20, high: 150, source: THRIFT_GUIDE_2026 },
  electronics: { low: 10, high: 80, source: THRIFT_GUIDE_2026 },
  other: { low: 5, high: 40, source: THRIFT_GUIDE_2026 },
};

export function suggestFmv(category: ItemCategory, qty = 1): FmvSuggestion | null {
  if (category === "cash") return null;
  const base = RANGES[category];
  return {
    low: Math.round(base.low * qty * 100) / 100,
    high: Math.round(base.high * qty * 100) / 100,
    source: base.source,
  };
}

export function midRange(s: FmvSuggestion): number {
  return Math.round(((s.low + s.high) / 2) * 100) / 100;
}

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  clothing: "Clothing",
  household: "Household",
  furniture: "Furniture",
  electronics: "Electronics",
  other: "Other",
  cash: "Cash",
};
