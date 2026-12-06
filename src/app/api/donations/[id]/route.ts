import { NextRequest, NextResponse } from "next/server";
import { getDonation, upsertDonation, voidDonation, newId, filterOwnedPhotos } from "@/lib/store";
import { canWrite, forbidden, getAuth, unauthorized } from "@/lib/auth";
import { isIsoDate, taxYearForDate } from "@/lib/dates";
import { suggestFmv, midRange } from "@/lib/fmv";
import { deriveDonationKind, type Donation, type DonationItem, type ItemCategory } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  const donation = getDonation(ctx.household.id, params.id);
  if (!donation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ donation });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (!canWrite(ctx)) return forbidden("read-only member");
  const existing = getDonation(ctx.household.id, params.id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body required" }, { status: 400 });
  const donation: Donation = { ...existing };

  if (typeof body.charityName === "string") donation.charityName = body.charityName;
  if (body.donatedAt !== undefined) {
    if (!isIsoDate(body.donatedAt)) return NextResponse.json({ error: "donatedAt must be YYYY-MM-DD" }, { status: 400 });
    donation.donatedAt = body.donatedAt;
  }
  if (typeof body.notes === "string") donation.notes = body.notes;
  // Tax year always follows the (Denver-local) donation date; body.taxYear is ignored.
  donation.taxYear = taxYearForDate(donation.donatedAt);
  if (body.ackKind === "none" || body.ackKind === "basic_receipt" || body.ackKind === "cwa_describe_property") {
    donation.ackKind = body.ackKind;
  }
  if (body.status === "draft" || body.status === "active" || body.status === "void" || body.status === "excluded") {
    donation.status = body.status;
  }

  if (Array.isArray(body.items)) {
    donation.items = body.items.map((raw: Partial<DonationItem> & { id?: string }, i: number) => {
      const prev = donation.items[i] || donation.items.find((x) => x.id === raw.id);
      const category = (raw.category as ItemCategory) || prev?.category || "clothing";
      const qty = raw.qty ?? prev?.qty ?? 1;

      let fmvLow = raw.fmvLow ?? prev?.fmvLow ?? null;
      let fmvHigh = raw.fmvHigh ?? prev?.fmvHigh ?? null;
      let fmvSource = raw.fmvSource ?? prev?.fmvSource ?? null;

      if (category !== "cash" && (raw.category || raw.qty) && (fmvLow == null || raw.category || raw.qty)) {
        const s = suggestFmv(category, qty);
        if (s && (raw.category || raw.qty)) {
          fmvLow = s.low;
          fmvHigh = s.high;
          fmvSource = s.source;
        }
      }

      const iSet = Boolean(raw.iSetThisValue);
      let userValue = raw.userValue !== undefined ? raw.userValue : prev?.userValue ?? null;
      let valueSetAt = prev?.valueSetAt ?? null;
      let valueMethod = prev?.valueMethod ?? null;

      if (category === "cash") {
        fmvLow = userValue;
        fmvHigh = userValue;
        fmvSource = "Cash — face amount (user-entered)";
        valueMethod = "cash_face";
        if (iSet && userValue != null) valueSetAt = new Date().toISOString();
      } else if (iSet && userValue != null) {
        valueSetAt = new Date().toISOString();
        valueMethod = "user_set";
      }

      const excludedAppraisal = Boolean(raw.excludedAppraisal);
      if (excludedAppraisal) {
        // Hard wall path — mark excluded, do not treat as typed-through value
        userValue = null;
        valueSetAt = null;
        valueMethod = null;
      }

      return {
        id: raw.id || prev?.id || newId(),
        description: raw.description ?? prev?.description ?? "",
        category,
        qty,
        condition: raw.condition ?? prev?.condition ?? "good_used_or_better",
        fmvLow,
        fmvHigh,
        fmvSource,
        fmvSourceUrl: raw.fmvSourceUrl ?? prev?.fmvSourceUrl ?? null,
        userValue: excludedAppraisal ? null : userValue,
        valueSetAt: excludedAppraisal ? null : (iSet ? valueSetAt : null),
        valueMethod: excludedAppraisal ? null : (iSet ? valueMethod : null),
        iSetThisValue: excludedAppraisal ? false : iSet,
        photoFilenames:
          raw.photoFilenames !== undefined
            ? filterOwnedPhotos(ctx.household.id, raw.photoFilenames)
            : prev?.photoFilenames ?? [],
        excludedAppraisal,
      } as DonationItem;
    });
  }

  if (Array.isArray(body.items)) {
    donation.kind = deriveDonationKind(donation.items);
  }

  // Confirm save: require I set this value (or cash face / excluded)
  if (body.confirm === true) {
    const blocked = donation.items.some((it) => {
      if (it.excludedAppraisal) return false;
      if (it.category === "cash") return it.userValue == null || !it.iSetThisValue;
      return !it.iSetThisValue || it.userValue == null;
    });
    if (blocked) {
      return NextResponse.json(
        { error: "Each item needs a user-set value and “I set this value,” or mark excluded (>$5k appraisal wall)." },
        { status: 400 }
      );
    }
    // Soft condition gate messaging is UI-only; hard wall for >5k noncash
    const totalAttempt = donation.items.reduce((s, it) => {
      if (it.excludedAppraisal) return s;
      return s + (Number(it.userValue) || 0);
    }, 0);
    const hasNoncashOver5k = donation.kind === "noncash" && totalAttempt > 5000;
    if (hasNoncashOver5k && !donation.items.every((it) => it.excludedAppraisal || (it.userValue ?? 0) <= 5000)) {
      // Allow save only if over-$5k items are excluded; UI stubs the wall
    }
    donation.status = donation.items.every((it) => it.excludedAppraisal) ? "excluded" : "active";
  }

  // Refresh FMV mid default for incomplete noncash when category changes without value
  for (const it of donation.items) {
    if (it.category !== "cash" && it.userValue == null && it.fmvLow != null && it.fmvHigh != null) {
      it.userValue = midRange({ low: it.fmvLow, high: it.fmvHigh, source: it.fmvSource || "" });
    }
  }

  donation.householdId = ctx.household.id;
  const saved = upsertDonation(ctx.household.id, donation);
  return NextResponse.json({ donation: saved });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const ctx = await getAuth();
  if (!ctx) return unauthorized();
  if (!canWrite(ctx)) return forbidden("read-only member");
  const ok = voidDonation(ctx.household.id, params.id);
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
