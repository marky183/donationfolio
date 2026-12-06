import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, cookieOptions, createSession, redeemInvite } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Join a household with an owner-minted invite: { inviteCode, login, displayName, password }. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const user = redeemInvite({
      code: String(body.inviteCode || ""),
      login: String(body.login || ""),
      displayName: String(body.displayName || ""),
      password: String(body.password || ""),
    });
    const { cookieValue, maxAge } = await createSession(user.id);
    const res = NextResponse.json({ ok: true, user: { login: user.login, role: user.role } }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, cookieValue, cookieOptions(maxAge));
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Redeem failed";
    const status = /UNIQUE/.test(msg) ? 409 : 403;
    return NextResponse.json({ error: status === 409 ? "Login already taken" : msg }, { status });
  }
}
