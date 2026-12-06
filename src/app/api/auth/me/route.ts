import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const ctx = await getAuth();
  if (!ctx) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({
    authenticated: true,
    user: { login: ctx.user.login, displayName: ctx.user.displayName, role: ctx.user.role },
    household: ctx.household,
  });
}
