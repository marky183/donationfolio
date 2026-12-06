import { randomUUID, randomBytes } from "crypto";
import type { Donation, DonationItem, InviteCode, Role } from "./types";
import { getDb } from "./db";

/** Household-scoped data access. Every function takes the session's householdId. */

export function newId(): string {
  return randomUUID();
}

export function newItem(partial?: Partial<DonationItem>): DonationItem {
  return {
    id: newId(),
    description: "",
    category: "clothing",
    qty: 1,
    condition: "good_used_or_better",
    fmvLow: null,
    fmvHigh: null,
    fmvSource: null,
    fmvSourceUrl: null,
    userValue: null,
    valueSetAt: null,
    valueMethod: null,
    iSetThisValue: false,
    photoFilenames: [],
    excludedAppraisal: false,
    ...partial,
  };
}

type Row = { doc: string };

export function listDonations(householdId: string, taxYear?: number): Donation[] {
  const db = getDb();
  const rows = (taxYear != null
    ? db
        .prepare(
          "SELECT doc FROM donations WHERE household_id = ? AND tax_year = ? AND status != 'void'"
        )
        .all(householdId, taxYear)
    : db
        .prepare("SELECT doc FROM donations WHERE household_id = ? AND status != 'void'")
        .all(householdId)) as Row[];
  return rows
    .map((r) => JSON.parse(r.doc) as Donation)
    .sort((a, b) => (a.donatedAt < b.donatedAt ? 1 : a.donatedAt > b.donatedAt ? -1 : 0));
}

export function getDonation(householdId: string, id: string): Donation | null {
  const row = getDb()
    .prepare("SELECT doc FROM donations WHERE id = ? AND household_id = ?")
    .get(id, householdId) as Row | undefined;
  return row ? (JSON.parse(row.doc) as Donation) : null;
}

export function upsertDonation(householdId: string, donation: Donation): Donation {
  if (donation.householdId !== householdId) throw new Error("household mismatch");
  donation.updatedAt = new Date().toISOString();
  const db = getDb();
  const existing = db.prepare("SELECT household_id FROM donations WHERE id = ?").get(donation.id) as
    | { household_id: string }
    | undefined;
  if (existing && existing.household_id !== householdId) throw new Error("household mismatch");
  db.prepare(
    `INSERT INTO donations (id, household_id, tax_year, status, donated_at, doc, created_at, updated_at)
     VALUES (@id, @household_id, @tax_year, @status, @donated_at, @doc, @created_at, @updated_at)
     ON CONFLICT(id) DO UPDATE SET tax_year=excluded.tax_year, status=excluded.status,
       donated_at=excluded.donated_at, doc=excluded.doc, updated_at=excluded.updated_at
     WHERE donations.household_id = excluded.household_id`
  ).run({
    id: donation.id,
    household_id: householdId,
    tax_year: donation.taxYear,
    status: donation.status,
    donated_at: donation.donatedAt,
    doc: JSON.stringify(donation),
    created_at: donation.createdAt,
    updated_at: donation.updatedAt,
  });
  return donation;
}

export function voidDonation(householdId: string, id: string): boolean {
  const d = getDonation(householdId, id);
  if (!d) return false;
  d.status = "void";
  upsertDonation(householdId, d);
  return true;
}

/* ---------- uploads ownership ---------- */

export function recordUpload(opts: {
  filename: string;
  householdId: string;
  userId: string;
  mime: string;
  size: number;
}) {
  getDb()
    .prepare(
      "INSERT INTO uploads (filename, household_id, uploaded_by, mime, size, created_at) VALUES (?,?,?,?,?,?)"
    )
    .run(opts.filename, opts.householdId, opts.userId, opts.mime, opts.size, new Date().toISOString());
}

export function getUpload(householdId: string, filename: string): { mime: string } | null {
  const row = getDb()
    .prepare("SELECT mime FROM uploads WHERE filename = ? AND household_id = ?")
    .get(filename, householdId) as { mime: string } | undefined;
  return row ?? null;
}

export function listUploads(householdId: string): { filename: string; mime: string }[] {
  return getDb()
    .prepare("SELECT filename, mime FROM uploads WHERE household_id = ? ORDER BY created_at")
    .all(householdId) as { filename: string; mime: string }[];
}

/** Only keep photo references the household actually owns. */
export function filterOwnedPhotos(householdId: string, names: unknown): string[] {
  if (!Array.isArray(names)) return [];
  return names
    .filter((n): n is string => typeof n === "string")
    .filter((n) => getUpload(householdId, n) != null)
    .slice(0, 20);
}

/* ---------- invites (owner-only; for adding family later) ---------- */

type InviteRow = {
  code: string;
  household_id: string;
  role: Role;
  max_uses: number;
  used_count: number;
  note: string;
  created_at: string;
  active: number;
};

function inviteFromRow(r: InviteRow): InviteCode {
  return {
    code: r.code,
    householdId: r.household_id,
    role: r.role,
    maxUses: r.max_uses,
    usedCount: r.used_count,
    note: r.note,
    createdAt: r.created_at,
    active: r.active === 1,
  };
}

export function mintInvite(opts: {
  householdId: string;
  createdBy: string;
  code?: string;
  maxUses?: number;
  note?: string;
  role?: Role;
}): InviteCode {
  const code = (opts.code || `FAM-${randomBytes(6).toString("hex")}`).trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,40}$/.test(code)) throw new Error("Invite code must be 4-40 chars A-Z 0-9 -");
  const maxUses = Math.min(Math.max(Number(opts.maxUses) || 1, 1), 10);
  const role: Role = opts.role === "viewer" ? "viewer" : "member";
  const db = getDb();
  if (db.prepare("SELECT 1 FROM invites WHERE code = ?").get(code)) {
    throw new Error(`Invite already exists: ${code}`);
  }
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO invites (code, household_id, role, max_uses, used_count, note, created_by, created_at, active) VALUES (?,?,?,?,0,?,?,?,1)"
  ).run(code, opts.householdId, role, maxUses, String(opts.note || "").slice(0, 200), opts.createdBy, now);
  return inviteFromRow(db.prepare("SELECT * FROM invites WHERE code = ?").get(code) as InviteRow);
}

export function listInvites(householdId: string): InviteCode[] {
  return (
    getDb().prepare("SELECT * FROM invites WHERE household_id = ? ORDER BY created_at").all(householdId) as InviteRow[]
  ).map(inviteFromRow);
}

export function findInvite(code: string): InviteCode | null {
  const r = getDb()
    .prepare("SELECT * FROM invites WHERE code = ?")
    .get(code.trim().toUpperCase()) as InviteRow | undefined;
  return r ? inviteFromRow(r) : null;
}
