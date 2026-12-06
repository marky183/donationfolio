/**
 * Seeds a THROWAWAY test db (DF_DB_PATH must point outside data/) with two households:
 *   A: owner "alice-owner" + (later, via invite) member;  B: owner "bob-owner".
 * Never touches the live db.
 */
async function main() {
  const dbPath = process.env.DF_DB_PATH || "";
  if (!dbPath || dbPath.includes("/donationfolio/data/")) throw new Error("Refusing: DF_DB_PATH must be a throwaway test db");
  const { createHousehold, createUser } = await import("../src/lib/auth");
  const a = createHousehold("TestHouseholdA");
  const b = createHousehold("TestHouseholdB");
  createUser({ householdId: a.id, login: "alice-owner", displayName: "Alice", role: "owner", password: process.env.T_PW_A! });
  createUser({ householdId: b.id, login: "bob-owner", displayName: "Bob", role: "owner", password: process.env.T_PW_B! });
  console.log(`seeded test db ${dbPath}: households ${a.id}, ${b.id}`);
}
main();
