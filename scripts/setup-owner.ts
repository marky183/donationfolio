/**
 * One-time setup: creates .env (session secret) and the first owner account.
 * The generated password is written ONLY to .owner-credentials (chmod 600). Never printed.
 *
 * Optional env (or leave unset for demo defaults):
 *   DF_HOUSEHOLD_NAME  default "Demo Household"
 *   DF_OWNER_LOGIN     default "owner"
 *   DF_OWNER_NAME      default "Owner"
 *
 * Usage: npm run setup-owner
 */
import { randomBytes, randomInt } from "crypto";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "fs";
import path from "path";

const ROOT = process.cwd();
const ENV = path.join(ROOT, ".env");
const CREDS = path.join(ROOT, ".owner-credentials");

if (!existsSync(ENV) || !/DF_SESSION_SECRET=/.test(readFileSync(ENV, "utf8"))) {
  writeFileSync(ENV, `# Local only. Never commit.\nDF_SESSION_SECRET=${randomBytes(48).toString("base64url")}\n`, { mode: 0o600 });
}
chmodSync(ENV, 0o600);

async function main() {
  const { getDb } = await import("../src/lib/db");
  const { createHousehold, createUser } = await import("../src/lib/auth");
  const db = getDb();
  const existing = db.prepare("SELECT login FROM users WHERE role = 'owner'").get() as { login: string } | undefined;
  if (existing) {
    console.log(`Owner already exists (login: ${existing.login}). Nothing changed.`);
    return;
  }
  // 6 random chunks from a URL-safe alphabet
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const chunk = () => Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join("");
  const password = Array.from({ length: 6 }, chunk).join("-");
  const householdName = process.env.DF_HOUSEHOLD_NAME || "Demo Household";
  const login = process.env.DF_OWNER_LOGIN || "owner";
  const displayName = process.env.DF_OWNER_NAME || "Owner";
  const hh = createHousehold(householdName);
  const user = createUser({ householdId: hh.id, login, displayName, role: "owner", password });
  writeFileSync(
    CREDS,
    `# DonationFolio owner login. Keep private. Created ${new Date().toISOString()}\nurl=http://127.0.0.1:3000/login\nlogin=${user.login}\npassword=${password}\n`,
    { mode: 0o600 }
  );
  chmodSync(CREDS, 0o600);
  console.log(`Owner created: login=${user.login}, household=${hh.name} (${hh.id}). Password written to ${CREDS} (chmod 600).`);
}
main();
