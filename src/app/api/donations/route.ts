import { NextRequest, NextResponse } from "next/server";
import { canWrite, forbidden, getAuth, unauthorized } from "@/lib/auth";
import { filterOwnedPhotos, listDonations, newId, newItem, upsertDonation } from "@/lib/store";
import { suggestFmv, midRange } from "@/lib/fmv";
import { computeYearRollup } from "@/lib/flags";
import { denverToday, denverYear, isIsoDate, taxYearForDate } from "@/lib/dates";
import { requestNow } from "@/lib/clock";
import type { Donation, DonationKind, ItemCategory } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CATEGORIES: ItemCategory[] = ["clothing", "household", "furniture", "electronics", "other", "cash"];

export async function GET(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  const yearParam = req.nextUrl.searchParams.get("year");
  const taxYear = yearParam ? Number(yearParam) : denverYear(requestNow(req));
  if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2100) {
    return NextResponse.json({ error: "Invalid year" }, { status: 400 });
  }
  const donations = listDonations(ctx.household.id, taxYear);
  return NextResponse.json({
    taxYear,
    donations,
    rollup: computeYearRollup(donations, taxYear),
    user: { login: ctx.user.login, displayName: ctx.user.displayName, role: ctx.user.role },
    household: ctx.household,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (!canWrite(ctx)) return forbidden("read-only member");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body required" }, { status: 400 });

  const kind: DonationKind = body.kind === "cash" ? "cash" : "noncash";
  // Default date = today in America/Denver; tax year always follows the donation date.
  const donatedAt = isIsoDate(body.donatedAt) ? body.donatedAt : denverToday(requestNow(req));
  const taxYear = taxYearForDate(donatedAt);
  const charityName = String(body.charityName || "").slice(0, 200);
  const notes = String(body.notes || "").slice(0, 2000);
  const photoFilenames = filterOwnedPhotos(ctx.household.id, body.photoFilenames);
  const now = new Date().toISOString();

  let items;
  if (kind === "cash") {
    const amount = Math.max(0, Number(body.cashAmount) || 0);
    items = [
      newItem({
        description: String(body.description || "Cash gift").slice(0, 300),
        category: "cash",
        qty: 1,
        condition: "n_a",
        fmvLow: amount,
        fmvHigh: amount,
        fmvSource: "Cash — face amount (user-entered)",
        userValue: amount,
        valueSetAt: amount > 0 ? now : null,
        valueMethod: "cash_face",
        iSetThisValue: amount > 0,
        photoFilenames,
      }),
    ];
  } else {
    const category: ItemCategory = CATEGORIES.includes(body.category) && body.category !== "cash" ? body.category : "clothing";
    const qty = Math.max(1, Math.floor(Number(body.qty) || 1));
    const suggestion = suggestFmv(category, qty);
    items = [
      newItem({
        description: String(body.description || "").slice(0, 300),
        category,
        qty,
        condition: body.condition === "below_good" ? "below_good" : "good_used_or_better",
        fmvLow: suggestion?.low ?? null,
        fmvHigh: suggestion?.high ?? null,
        fmvSource: suggestion?.source ?? null,
        userValue: suggestion ? midRange(suggestion) : null,
        photoFilenames,
      }),
    ];
  }

  const donation: Donation = {
    id: newId(),
    householdId: ctx.household.id,
    createdByUserId: ctx.user.id,
    createdByName: ctx.user.displayName,
    taxYear,
    kind,
    donatedAt,
    charityName,
    notes,
    status: "draft",
    ackKind: "none",
    items,
    createdAt: now,
    updatedAt: now,
  };
  upsertDonation(ctx.household.id, donation);
  return NextResponse.json({ donation }, { status: 201 });
}
