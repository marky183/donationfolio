/**
 * Loads a handful of fictional demo gifts into the first owner's household
 * so the UI has something to show. Safe to run more than once (skips if
 * any donation already exists).
 *
 * Usage: npm run seed-demo
 */
async function main() {
  const { getDb } = await import("../src/lib/db");
  const { upsertDonation, newId, newItem } = await import("../src/lib/store");
  const { taxYearForDate } = await import("../src/lib/dates");

  const db = getDb();
  const owner = db.prepare(
    "SELECT id, household_id, display_name FROM users WHERE role = 'owner' LIMIT 1"
  ).get() as { id: string; household_id: string; display_name: string } | undefined;
  if (!owner) {
    throw new Error("No owner found. Run `npm run setup-owner` first.");
  }
  const existing = db.prepare(
    "SELECT COUNT(*) AS n FROM donations WHERE household_id = ?"
  ).get(owner.household_id) as { n: number };
  if (existing.n > 0) {
    console.log(`Household already has ${existing.n} donation(s); leaving them alone.`);
    return;
  }

  const now = new Date().toISOString();
  const rows: {
    kind: "noncash" | "cash";
    donatedAt: string;
    charityName: string;
    description: string;
    category: "clothing" | "household" | "furniture" | "cash";
    value: number;
    ackKind: "none" | "basic_receipt";
    status: "active" | "excluded";
    qty?: number;
  }[] = [
    { kind: "noncash", donatedAt: "2026-10-01", charityName: "Goodwill Demo", description: "Men's gray sweater", category: "clothing", value: 9, ackKind: "none", status: "active" },
    { kind: "cash", donatedAt: "2026-10-01", charityName: "Test Food Bank", description: "Cash gift", category: "cash", value: 75, ackKind: "basic_receipt", status: "active" },
    { kind: "noncash", donatedAt: "2026-10-01", charityName: "Museum", description: "Furniture (demo, excluded)", category: "furniture", value: 0, ackKind: "none", status: "excluded" },
    { kind: "cash", donatedAt: "2026-10-01", charityName: "Food Bank", description: "Cash gift", category: "cash", value: 100, ackKind: "basic_receipt", status: "active" },
    { kind: "noncash", donatedAt: "2026-09-15", charityName: "Goodwill Industries", description: "Household goods", category: "household", value: 30, ackKind: "none", status: "active", qty: 2 },
  ];

  for (const row of rows) {
    const item = newItem({
      description: row.description,
      category: row.category,
      qty: row.qty ?? 1,
      userValue: row.value,
      valueSetAt: now,
      valueMethod: row.kind === "cash" ? "cash_face" : "user_set",
      iSetThisValue: true,
      excludedAppraisal: row.status === "excluded",
    });
    upsertDonation(owner.household_id, {
      id: newId(),
      householdId: owner.household_id,
      createdByUserId: owner.id,
      createdByName: owner.display_name,
      taxYear: taxYearForDate(row.donatedAt),
      kind: row.kind,
      donatedAt: row.donatedAt,
      charityName: row.charityName,
      notes: "Fictional demo data",
      status: row.status,
      ackKind: row.ackKind,
      items: [item],
      createdAt: now,
      updatedAt: now,
    });
  }
  console.log(`Seeded ${rows.length} fictional demo donations.`);
}
main();
