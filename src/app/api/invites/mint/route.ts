import { NextRequest, NextResponse } from "next/server";
import { forbidden, getAuth, unauthorized } from "@/lib/auth";
import { listInvites, mintInvite } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Owner-only. POST { code?, maxUses?, note?, role? } mints an invite into the owner's household. */
export async function POST(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (ctx.user.role !== "owner") return forbidden("owner only");
  try {
    const body = await req.json().catch(() => ({}));
    const invite = mintInvite({
      householdId: ctx.household.id,
      createdBy: ctx.user.id,
      code: body.code,
      maxUses: body.maxUses,
      note: body.note,
      role: body.role,
    });
    return NextResponse.json({ ok: true, invite }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Mint failed" }, { status: 400 });
  }
}

/** Owner-only list of this household's invites. */
export async function GET() {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (ctx.user.role !== "owner") return forbidden("owner only");
  return NextResponse.json({ invites: listInvites(ctx.household.id) });
}
