import { NextResponse } from "next/server";
import { SESSION_COOKIE, cookieOptions, destroySession, getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  const ctx = await getAuth();
  if (ctx) destroySession(ctx.token);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  return res;
}
