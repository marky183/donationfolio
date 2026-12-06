import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  checkLogin,
  clearFailedLogins,
  cookieOptions,
  createSession,
  loginRateLimited,
  noteFailedLogin,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const login = String(body.login || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!login || !password) return NextResponse.json({ error: "login and password required" }, { status: 400 });
  if (loginRateLimited(login)) {
    return NextResponse.json({ error: "Too many attempts. Wait 10 minutes." }, { status: 429 });
  }
  const user = checkLogin(login, password);
  if (!user) {
    noteFailedLogin(login);
    return NextResponse.json({ error: "Wrong login or password" }, { status: 401 });
  }
  clearFailedLogins(login);
  const { cookieValue, maxAge } = await createSession(user.id);
  const res = NextResponse.json({ ok: true, user: { login: user.login, displayName: user.displayName, role: user.role } });
  res.cookies.set(SESSION_COOKIE, cookieValue, cookieOptions(maxAge));
  return res;
}
