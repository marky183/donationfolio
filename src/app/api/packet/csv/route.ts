import { NextRequest, NextResponse } from "next/server";
import { getAuth, unauthorized } from "@/lib/auth";
import { listDonations } from "@/lib/store";
import { buildPacketCsv } from "@/lib/packet";
import { denverYear } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  const yearParam = req.nextUrl.searchParams.get("year");
  const taxYear = yearParam ? Number(yearParam) : denverYear();
  if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2100) {
    return NextResponse.json({ error: "Invalid year" }, { status: 400 });
  }
  const csv = buildPacketCsv(listDonations(ctx.household.id, taxYear), taxYear);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="donationfolio-packet-${taxYear}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
