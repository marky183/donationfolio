/**
 * Migrate the legacy JSON store (data/store.json) to SQLite.
 *
 * Default (2026-10-19): every legacy donation was test/demo data, so they are ARCHIVED,
 * not imported: copied to data/archive/<date>/store.json + donations.json, and the
 * photos they reference are moved to data/archive/<date>/uploads/. Nothing is deleted.
 * The live db starts empty. Legacy invites/sessions/magic links are NOT carried over
 * (the old open invite codes and demo user are retired).
 *
 * --import  : instead import legacy donations into the owner's household (for real data later).
 * Usage: npx tsx scripts/migrate-json-to-sqlite.ts [--import] [--store path]
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, statSync } from "fs";
import path from "path";

const args = process.argv.slice(2);
const doImport = args.includes("--import");
const storeArg = args.indexOf("--store");

async function main() {
  const { LEGACY_STORE_PATH, DATA_DIR, UPLOADS_DIR } = await import("../src/lib/paths");
  const { getDb } = await import("../src/lib/db");
  const { upsertDonation, recordUpload } = await import("../src/lib/store");
  const { taxYearForDate } = await import("../src/lib/dates");
  const storePath = storeArg >= 0 ? args[storeArg + 1] : LEGACY_STORE_PATH;
  if (!existsSync(storePath)) {
    console.log(`No legacy store at ${storePath}; nothing to migrate.`);
    return;
  }
  const legacy = JSON.parse(readFileSync(storePath, "utf8"));
  const donations: any[] = Array.isArray(legacy.donations) ? legacy.donations : [];
  const db = getDb();
  const stamp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
  const archiveDir = path.join(DATA_DIR, "archive", stamp);
  mkdirSync(path.join(archiveDir, "uploads"), { recursive: true });
  copyFileSync(storePath, path.join(archiveDir, "store.json"));

  if (!doImport) {
    writeFileSync(path.join(archiveDir, "donations.json"), JSON.stringify(donations, null, 2));
    let moved = 0;
    for (const d of donations)
      for (const it of d.items || [])
        for (const fn of it.photoFilenames || []) {
          const src = path.join(UPLOADS_DIR, path.basename(fn));
          if (existsSync(src)) {
            renameSync(src, path.join(archiveDir, "uploads", path.basename(fn)));
            moved++;
          }
        }
    renameSync(storePath, `${storePath}.migrated-${stamp}`);
    db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('legacy_json_migrated', ?)").run(
      JSON.stringify({ at: new Date().toISOString(), archived: donations.length, mode: "archive", archiveDir })
    );
    console.log(
      `Archived ${donations.length} legacy test/demo donations + ${moved} photo(s) to ${archiveDir}. Live db has ${
        (db.prepare("SELECT COUNT(*) n FROM donations").get() as { n: number }).n
      } donations. Legacy store renamed to ${path.basename(storePath)}.migrated-${stamp}.`
    );
    return;
  }

  const owner = db.prepare("SELECT id, household_id, display_name FROM users WHERE role='owner'").get() as
    | { id: string; household_id: string; display_name: string }
    | undefined;
  if (!owner) throw new Error("Run scripts/setup-owner.ts first");
  let n = 0;
  for (const d of donations) {
    const { userId: _u, ...rest } = d;
    const doc = { ...rest, householdId: owner.household_id, createdByUserId: owner.id, createdByName: owner.display_name };
    doc.taxYear = taxYearForDate(doc.donatedAt);
    upsertDonation(owner.household_id, doc);
    for (const it of doc.items || [])
      for (const fn of it.photoFilenames || []) {
        const p = path.join(UPLOADS_DIR, path.basename(fn));
        if (existsSync(p) && !db.prepare("SELECT 1 FROM uploads WHERE filename=?").get(fn))
          recordUpload({ filename: fn, householdId: owner.household_id, userId: owner.id, mime: "image/jpeg", size: statSync(p).size });
      }
    n++;
  }
  console.log(`Imported ${n} donations into household ${owner.household_id}.`);
}
main();
