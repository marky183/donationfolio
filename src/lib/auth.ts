import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getDb } from "./db";
import { SESSION_COOKIE, signToken, verifySignedCookie } from "./sessionSig";
import { hashPassword, verifyPassword } from "./password";
import type { AppUser, Household, Role } from "./types";

export { SESSION_COOKIE };
const SESSION_DAYS = 14;

export interface AuthCtx {
  user: AppUser;
  household: Household;
  token: string;
}

type UserRow = {
  id: string;
  household_id: string;
  login: string;
  display_name: string;
  role: Role;
  password_hash: string;
  household_name: string;
};

function toUser(r: UserRow): AppUser {
  return {
    id: r.id,
    householdId: r.household_id,
    login: r.login,
    displayName: r.display_name,
    role: r.role,
  };
}

/** Full server-side session check: signed cookie + live, unexpired session row. */
export async function getAuth(): Promise<AuthCtx | null> {
  const raw = cookies().get(SESSION_COOKIE)?.value;
  const token = await verifySignedCookie(raw);
  if (!token) return null;
  const row = getDb()
    .prepare(
      `SELECT u.*, h.name AS household_name, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id JOIN households h ON h.id = u.household_id
       WHERE s.token = ?`
    )
    .get(token) as (UserRow & { expires_at: string }) | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return {
    user: toUser(row),
    household: { id: row.household_id, name: row.household_name },
    token,
  };
}

export function unauthorized() {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

export function forbidden(msg = "forbidden") {
  return NextResponse.json({ error: msg }, { status: 403 });
}

export function canWrite(ctx: AuthCtx): boolean {
  return ctx.user.role === "owner" || ctx.user.role === "member";
}

export function cookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
    // Box-only over http://127.0.0.1; set DF_COOKIE_SECURE=1 if ever served over https.
    secure: process.env.DF_COOKIE_SECURE === "1",
    maxAge: maxAgeSec,
  };
}

export async function createSession(userId: string): Promise<{ cookieValue: string; maxAge: number }> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000);
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now.toISOString());
  db.prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)").run(
    token,
    userId,
    now.toISOString(),
    expires.toISOString()
  );
  return { cookieValue: await signToken(token), maxAge: SESSION_DAYS * 86400 };
}

export function destroySession(token: string) {
  getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

/* ---------- password login ---------- */

const attempts = new Map<string, { n: number; first: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export function loginRateLimited(key: string): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || now - a.first > WINDOW_MS) return false;
  return a.n >= MAX_ATTEMPTS;
}

export function noteFailedLogin(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || now - a.first > WINDOW_MS) attempts.set(key, { n: 1, first: now });
  else a.n += 1;
}

export function clearFailedLogins(key: string) {
  attempts.delete(key);
}

export function checkLogin(login: string, password: string): AppUser | null {
  const row = getDb()
    .prepare(
      "SELECT u.*, h.name AS household_name FROM users u JOIN households h ON h.id = u.household_id WHERE u.login = ?"
    )
    .get(login.trim().toLowerCase()) as UserRow | undefined;
  if (!row) {
    // burn similar time to avoid user enumeration by timing
    verifyPassword(password, hashPassword("x"));
    return null;
  }
  return verifyPassword(password, row.password_hash) ? toUser(row) : null;
}

/* ---------- account creation (scripts + invite redemption) ---------- */

export function createHousehold(name: string): Household {
  const id = `hh-${randomBytes(6).toString("hex")}`;
  getDb()
    .prepare("INSERT INTO households (id, name, created_at) VALUES (?,?,?)")
    .run(id, name, new Date().toISOString());
  return { id, name };
}

export function createUser(opts: {
  householdId: string;
  login: string;
  displayName: string;
  role: Role;
  password: string;
}): AppUser {
  const login = opts.login.trim().toLowerCase();
  if (!/^[a-z0-9._@-]{2,64}$/.test(login)) throw new Error("Login must be 2-64 chars (a-z 0-9 . _ @ -)");
  if (opts.password.length < 12) throw new Error("Password must be at least 12 characters");
  const id = `u-${randomBytes(6).toString("hex")}`;
  getDb()
    .prepare(
      "INSERT INTO users (id, household_id, login, display_name, role, password_hash, created_at) VALUES (?,?,?,?,?,?,?)"
    )
    .run(id, opts.householdId, login, opts.displayName, opts.role, hashPassword(opts.password), new Date().toISOString());
  return { id, householdId: opts.householdId, login, displayName: opts.displayName, role: opts.role };
}

/** Redeem an owner-minted invite: creates a member in that invite's household. Atomic. */
export function redeemInvite(opts: {
  code: string;
  login: string;
  displayName: string;
  password: string;
}): AppUser {
  const db = getDb();
  const tx = db.transaction(() => {
    const inv = db
      .prepare("SELECT * FROM invites WHERE code = ?")
      .get(opts.code.trim().toUpperCase()) as
      | { code: string; household_id: string; role: Role; max_uses: number; used_count: number; active: number }
      | undefined;
    if (!inv || inv.active !== 1) throw new Error("Invalid invite code");
    if (inv.used_count >= inv.max_uses) throw new Error("Invite code exhausted");
    const user = createUser({
      householdId: inv.household_id,
      login: opts.login,
      displayName: opts.displayName || opts.login,
      role: inv.role === "viewer" ? "viewer" : "member",
      password: opts.password,
    });
    db.prepare("UPDATE invites SET used_count = used_count + 1 WHERE code = ?").run(inv.code);
    return user;
  });
  return tx();
}
