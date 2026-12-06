import { NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import path from "path";
import { zipSync } from "fflate";
import { forbidden, getAuth, unauthorized } from "@/lib/auth";
import { listDonations, listUploads } from "@/lib/store";
import { buildPacketCsv } from "@/lib/packet";
import { UPLOADS_DIR } from "@/lib/paths";
import { denverToday } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Owner-only: zip of every household photo/receipt + the all-years CSV + raw JSON. */
export async function GET() {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (ctx.user.role !== "owner") return forbidden("owner only");
  const files: Record<string, Uint8Array> = {};
  for (const u of listUploads(ctx.household.id)) {
    const p = path.join(UPLOADS_DIR, path.basename(u.filename));
    if (existsSync(p)) files[`photos/${u.filename}`] = readFileSync(p);
  }
  const all = listDonations(ctx.household.id);
  const years = Array.from(new Set(all.map((d) => d.taxYear))).sort();
  for (const y of years) files[`csv/donationfolio-${y}.csv`] = new TextEncoder().encode(buildPacketCsv(all, y));
  files["donations.json"] = new TextEncoder().encode(JSON.stringify(all, null, 2));
  const zip = zipSync(files, { level: 0 });
  return new NextResponse(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="donationfolio-export-${denverToday()}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
