import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * The old "continue as demo user" door. Closed: returns 404 unless the server was
 * started with DF_DEV=1, and even then it creates no account (there is no demo user
 * in the family db). Kept only so the old URL answers predictably.
 */
export async function POST() {
  if (process.env.DF_DEV !== "1") {
    return NextResponse.json({ error: "demo login disabled" }, { status: 404 });
  }
  return NextResponse.json(
    { error: "DF_DEV=1 is set, but there is no demo account in the family db. Use /api/auth/login." },
    { status: 403 }
  );
}

export const GET = POST;
