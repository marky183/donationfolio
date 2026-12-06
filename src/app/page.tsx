"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/Nav";
import { denverYear } from "@/lib/dates";
import { HomeTierAlerts } from "@/components/AwarenessBanners";
import { formatUsd } from "@/components/Money";
import {
  donationItemCount,
  donationUserValueTotal,
  type Donation,
} from "@/lib/types";
import { yearAwarenessSummary, flagLabel, type YearRollup } from "@/lib/flags";
import { YearRollupBanner } from "@/components/AwarenessBanners";

const TAX_YEAR = denverYear();

export default function HomePage() {
  const [donations, setDonations] = useState<Donation[]>([]);
  const [rollup, setRollup] = useState<YearRollup | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/donations?year=${TAX_YEAR}`)
      .then((r) => r.json())
      .then((data) => {
        setDonations(data.donations || []);
        setRollup(data.rollup || null);
      })
      .finally(() => setLoading(false));
  }, []);

  const active = useMemo(
    () => donations.filter((d) => d.status === "active" || d.status === "excluded"),
    [donations]
  );

  const itemCount = active.reduce((n, d) => n + donationItemCount(d), 0);
  const fmvTotal = active.reduce((n, d) => n + donationUserValueTotal(d), 0);
  const summary = yearAwarenessSummary(active, rollup);
  const recent = active.slice(0, 5);

  return (
    <AppShell>
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">DonationFolio</h1>
        <span className="rounded-full border border-stone-300 bg-white px-3 py-1 text-sm font-medium">
          {TAX_YEAR} ▾
        </span>
      </header>

      <Link
        href="/capture"
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white shadow-sm"
      >
        <span className="text-lg leading-none">+</span> Add donation
      </Link>

      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-2xl font-bold tabular-nums">{loading ? "…" : itemCount}</p>
          <p className="text-xs text-stone-500">items this tax year</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-medium text-stone-500">User-set FMV</p>
          <p className="text-2xl font-bold tabular-nums">
            {loading ? "…" : formatUsd(fmvTotal)}
          </p>
          <p className="text-[11px] text-stone-400">(NOT a deduction)</p>
        </div>
      </div>

      <YearRollupBanner rollup={rollup} />

      <HomeTierAlerts
        missingReceipt={summary.missingReceipt}
        missingCwa={summary.missingCwa}
        sectionA={summary.sectionA}
        appraisalExcluded={summary.appraisalExcluded}
      />

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-700">Recent donations</h2>
          <Link href="/vault" className="text-xs font-medium text-stone-500">
            View all →
          </Link>
        </div>
        {loading && <p className="text-sm text-stone-400">Loading…</p>}
        {!loading && recent.length === 0 && (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
            No donations yet. Capture a photo or cash gift to start.
          </p>
        )}
        <ul className="space-y-2">
          {recent.map((d) => (
            <li key={d.id}>
              <Link
                href={`/review?id=${d.id}`}
                className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3"
              >
                <Thumb donation={d} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {formatDate(d.donatedAt)} · {d.charityName || "No charity yet"}
                  </p>
                  <p className="truncate text-xs text-stone-500">
                    {d.kind === "cash" ? "Cash" : d.items[0]?.category || "Noncash"} — user-set
                    FMV {formatUsd(donationUserValueTotal(d))}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-600">
                  {flagLabel(d, rollup)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-8 text-center text-[11px] text-stone-400">
        DonationFolio · recordkeeper only · not tax advice
      </p>
    </AppShell>
  );
}

function Thumb({ donation }: { donation: Donation }) {
  const photo = donation.items.flatMap((i) => i.photoFilenames)[0];
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/uploads/${photo}`}
        alt=""
        className="h-12 w-12 rounded-xl object-cover bg-stone-100"
      />
    );
  }
  return (
    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-stone-100 text-lg">
      {donation.kind === "cash" ? "$" : "📦"}
    </div>
  );
}

function formatDate(iso: string) {
  try {
    return new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}
