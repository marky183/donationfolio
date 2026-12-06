import { NextRequest, NextResponse } from "next/server";
import { getAuth, unauthorized } from "@/lib/auth";
import { listDonations } from "@/lib/store";
import { buildPacketSummary } from "@/lib/packet";
import { buildPacketPdf } from "@/lib/packetPdf";
import { denverYear } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  try {
    const yearParam = req.nextUrl.searchParams.get("year");
    const taxYear = yearParam ? Number(yearParam) : denverYear();
    if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return NextResponse.json({ error: "Invalid year" }, { status: 400 });
    }
    const summary = buildPacketSummary(
      { displayName: ctx.user.displayName, login: ctx.user.login, householdName: ctx.household.name },
      listDonations(ctx.household.id, taxYear),
      taxYear
    );
    const pdf = await buildPacketPdf(summary);
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="donationfolio-packet-${taxYear}.pdf"`,
        "Cache-Control": "no-store",
        "Content-Length": String(pdf.byteLength),
      },
    });
  } catch (err) {
    console.error("packet pdf error", err);
    return NextResponse.json({ error: "PDF failed" }, { status: 500 });
  }
}
