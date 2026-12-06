/** DonationFolio v1 types — recordkeeper model; user sets FMV. */

export type DonationKind = "noncash" | "cash";

export type ItemCategory =
  | "clothing"
  | "household"
  | "furniture"
  | "electronics"
  | "other"
  | "cash";

export type Condition = "good_used_or_better" | "below_good" | "n_a";

export type DonationStatus = "draft" | "active" | "void" | "excluded";

export type AckKind = "none" | "basic_receipt" | "cwa_describe_property";

export interface FmvSuggestion {
  low: number;
  high: number;
  source: string;
  sourceUrl?: string;
}

export interface DonationItem {
  id: string;
  description: string;
  category: ItemCategory;
  qty: number;
  condition: Condition;
  fmvLow: number | null;
  fmvHigh: number | null;
  fmvSource: string | null;
  fmvSourceUrl?: string | null;
  userValue: number | null;
  valueSetAt: string | null;
  valueMethod: "user_set" | "cash_face" | null;
  iSetThisValue: boolean;
  photoFilenames: string[];
  excludedAppraisal: boolean;
}

export interface Donation {
  id: string;
  /** Every donation belongs to exactly one household; all reads/writes are scoped by it. */
  householdId: string;
  /** Who logged it (household member). */
  createdByUserId: string;
  createdByName: string;
  taxYear: number;
  kind: DonationKind;
  donatedAt: string; // ISO date YYYY-MM-DD
  charityName: string;
  charityEin?: string;
  notes: string;
  status: DonationStatus;
  ackKind: AckKind;
  items: DonationItem[];
  createdAt: string;
  updatedAt: string;
}

export type Role = "owner" | "member" | "viewer";

export interface Household {
  id: string;
  name: string;
}

export interface AppUser {
  id: string;
  householdId: string;
  login: string;
  displayName: string;
  role: Role;
}

/** Shown on packet cover. */
export interface PacketUser {
  displayName: string;
  login: string;
  householdName: string;
}

export interface InviteCode {
  code: string;
  householdId: string;
  role: Role;
  maxUses: number;
  usedCount: number;
  note: string;
  createdAt: string;
  active: boolean;
}

export interface AwarenessFlags {
  needsReceiptList: boolean; // under $250
  needsCwa: boolean; // $250–$500
  needs8283SectionA: boolean; // over $500–$5k
  appraisalBlockSectionB: boolean; // over $5k
}

export function donationUserValueTotal(d: Donation): number {
  return d.items.reduce((sum, it) => {
    if (it.excludedAppraisal) return sum;
    return sum + (it.userValue ?? 0);
  }, 0);
}

export function donationItemCount(d: Donation): number {
  return d.items.reduce((n, it) => n + (it.qty || 1), 0);
}

/** Derive trip kind: cash only if every item is cash. */
export function deriveDonationKind(items: DonationItem[]): DonationKind {
  if (items.length === 0) return "noncash";
  return items.every((it) => it.category === "cash") ? "cash" : "noncash";
}
