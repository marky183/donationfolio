import { NextResponse } from "next/server";
import { forbidden, getAuth, unauthorized } from "@/lib/auth";
import { listDonations } from "@/lib/store";
import { buildPacketCsv } from "@/lib/packet";
import { denverToday } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Owner-only: every tax year for the household, one CSV (packet columns, year-level flags per year). */
export async function GET() {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (ctx.user.role !== "owner") return forbidden("owner only");
  const all = listDonations(ctx.household.id);
  const years = Array.from(new Set(all.map((d) => d.taxYear))).sort();
  let out = "";
  years.forEach((y, i) => {
    const csv = buildPacketCsv(all, y);
    out += i === 0 ? csv : csv.split("\n").slice(1).join("\n");
  });
  if (!out) out = buildPacketCsv([], new Date().getFullYear()).split("\n")[0] + "\n";
  return new NextResponse(out, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="donationfolio-export-${denverToday()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
