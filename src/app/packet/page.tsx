"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/Nav";
import { denverYear } from "@/lib/dates";
import { YearRollupBanner } from "@/components/AwarenessBanners";
import type { YearRollup } from "@/lib/flags";
import { formatUsd } from "@/components/Money";
import {
  donationItemCount,
  donationUserValueTotal,
  type Donation,
} from "@/lib/types";

const TAX_YEAR = denverYear();

export default function PacketPage() {
  const [year, setYear] = useState(TAX_YEAR);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [rollup, setRollup] = useState<YearRollup | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"pdf" | "csv" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/donations?year=${year}`)
      .then((r) => r.json())
      .then((data) => {
        const list = (data.donations || []).filter(
          (d: Donation) => d.status === "active" || d.status === "excluded"
        );
        setDonations(list);
        setRollup(data.rollup || null);
      })
      .finally(() => setLoading(false));
  }, [year]);

  const itemCount = donations.reduce((n, d) => n + donationItemCount(d), 0);
  const fmvTotal = donations.reduce((n, d) => n + donationUserValueTotal(d), 0);

  async function download(kind: "pdf" | "csv") {
    setError(null);
    setBusy(kind);
    try {
      const res = await fetch(`/api/packet/${kind}?year=${year}`);
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `donationfolio-packet-${year}.${kind}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppShell>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Year-end packet</h1>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="rounded-full border border-stone-300 bg-white px-3 py-1 text-sm font-medium"
        >
          {[TAX_YEAR, TAX_YEAR - 1, TAX_YEAR - 2].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </header>

      <p className="mb-4 text-sm text-stone-600">
        Download a PDF (human-readable) and CSV (accountant-friendly) of your
        recorded gifts. Values are <strong>user-set FMV</strong> — not a
        deduction. Disclaimer included every time.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-3">
          <p className="text-xs text-stone-500">Donations</p>
          <p className="text-xl font-bold tabular-nums">
            {loading ? "…" : donations.length}
          </p>
          <p className="text-[11px] text-stone-400">{itemCount} items</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-3">
          <p className="text-xs text-stone-500">User-set FMV</p>
          <p className="text-xl font-bold tabular-nums">
            {loading ? "…" : formatUsd(fmvTotal)}
          </p>
          <p className="text-[11px] text-stone-400">(NOT a deduction)</p>
        </div>
      </div>

      <YearRollupBanner rollup={rollup} />

      <div className="mb-4 space-y-2 rounded-2xl border border-stone-200 bg-white p-4">
        <p className="text-sm font-semibold text-stone-800">Exports for {year}</p>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => download("pdf")}
          className="w-full rounded-2xl bg-stone-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy === "pdf" ? "Building PDF…" : "Download PDF packet"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => download("csv")}
          className="w-full rounded-2xl border border-stone-300 bg-white py-3 text-sm font-semibold disabled:opacity-50"
        >
          {busy === "csv" ? "Building CSV…" : "Download CSV"}
        </button>
        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}
      </div>

      <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
        <p className="font-semibold">What’s in the PDF</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>Cover + summary (counts, user-set FMV total)</li>
          <li>Disclaimer — recordkeeper; not tax advice; not IRS-approved</li>
          <li>Tax-year totals across all trips (8283 §A / similar-item appraisal wall awareness)</li>
          <li>Donation/item list with ranges, sources, your values, photo filenames</li>
          <li>
            Four-tier awareness worksheet (under $250 / CWA / 8283 §A awareness /
            &gt;$5k appraisal) — soft helper only; we do not file 8283
          </li>
        </ul>
      </section>

      <p className="text-[11px] leading-relaxed text-stone-400">
        Packet footer brand: DonationFolio. Optional “Name on packet” prompt
        deferred. TXF deferred until mapping is clean. Direct links also work:{" "}
        <code className="text-stone-500">/api/packet/pdf?year={year}</code>,{" "}
        <code className="text-stone-500">/api/packet/csv?year={year}</code>.
      </p>

      <Link href="/vault" className="mt-4 inline-block text-sm text-stone-600 underline">
        ← Back to vault
      </Link>
    </AppShell>
  );
}
