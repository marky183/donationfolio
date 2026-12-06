#!/usr/bin/env node
/**
 * Mint a closed-beta invite code into data/store.json
 * Usage: node scripts/mint-invite.mjs [CODE] [maxUses]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { randomUUID } from "crypto";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const storePath = join(root, "data", "store.json");
mkdirSync(join(root, "data"), { recursive: true });

const code = (process.argv[2] || `BETA-${randomUUID().slice(0, 8)}`).toUpperCase();
const maxUses = Number(process.argv[3]) || 10;

let store = {
  version: 2,
  user: {
    id: "demo-user-1",
    email: "demo@donationfolio.local",
    displayName: "Demo User",
  },
  donations: [],
  invites: [],
  sessions: [],
  magicLinks: [],
};

if (existsSync(storePath)) {
  store = { ...store, ...JSON.parse(readFileSync(storePath, "utf8")) };
  store.invites = Array.isArray(store.invites) ? store.invites : [];
}

if (store.invites.some((i) => i.code === code)) {
  console.error(`Invite already exists: ${code}`);
  process.exit(1);
}

const invite = {
  code,
  maxUses,
  usedCount: 0,
  note: "Minted via scripts/mint-invite.mjs",
  createdAt: new Date().toISOString(),
  active: true,
};
store.invites.push(invite);
writeFileSync(storePath, JSON.stringify(store, null, 2));
console.log(JSON.stringify({ ok: true, invite }, null, 2));
