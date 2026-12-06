"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/Nav";
import { denverYear } from "@/lib/dates";
import { formatUsd } from "@/components/Money";
import {
  donationItemCount,
  donationUserValueTotal,
  type Donation,
} from "@/lib/types";
import { computeAwarenessFlags, flagLabel, type YearRollup } from "@/lib/flags";
import { YearRollupBanner } from "@/components/AwarenessBanners";

const TAX_YEAR = denverYear();

export default function VaultPage() {
  const [donations, setDonations] = useState<Donation[]>([]);
  const [rollup, setRollup] = useState<YearRollup | null>(null);
  const [loading, setLoading] = useState(true);
  const [flagFilter, setFlagFilter] = useState("all");

  useEffect(() => {
    fetch(`/api/donations?year=${TAX_YEAR}`)
      .then((r) => r.json())
      .then((data) => {
        setDonations(data.donations || []);
        setRollup(data.rollup || null);
      })
      .finally(() => setLoading(false));
  }, []);

  const list = useMemo(() => {
    const active = donations.filter(
      (d) => d.status === "active" || d.status === "excluded" || d.status === "draft"
    );
    if (flagFilter === "all") return active;
    return active.filter((d) => {
      const f = computeAwarenessFlags(d, rollup);
      if (flagFilter === "receipt") return f.needsReceiptList;
      if (flagFilter === "cwa") return f.needsCwa;
      if (flagFilter === "section_a") return f.needs8283SectionA;
      if (flagFilter === "appraisal")
        return f.appraisalBlockSectionB || d.items.some((i) => i.excludedAppraisal);
      return true;
    });
  }, [donations, flagFilter, rollup]);

  return (
    <AppShell>
      <header className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold">Vault · {TAX_YEAR}</h1>
        <Link
          href="/capture"
          className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white"
        >
          + Add
        </Link>
      </header>
      <p className="mb-3 text-xs text-stone-500">
        Ack vault: basic receipt vs CWA · user-set FMV only
      </p>

      <div className="mb-4">
        <YearRollupBanner rollup={rollup} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <select
          value={flagFilter}
          onChange={(e) => setFlagFilter(e.target.value)}
          className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium"
        >
          <option value="all">Flags ▾ all</option>
          <option value="receipt">Needs receipt</option>
          <option value="cwa">Needs CWA</option>
          <option value="section_a">§A awareness</option>
          <option value="appraisal">Appraisal wall</option>
        </select>
      </div>

      {loading && <p className="text-sm text-stone-400">Loading…</p>}
      {!loading && list.length === 0 && (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
          No donations in the vault yet.
        </p>
      )}

      <ul className="space-y-3">
        {list.map((d) => {
          const f = computeAwarenessFlags(d, rollup);
          const excluded = d.items.some((i) => i.excludedAppraisal) || d.status === "excluded";
          return (
            <li key={d.id}>
              <Link
                href={`/review?id=${d.id}`}
                className="block rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      {formatDate(d.donatedAt)} · {d.charityName || "Unnamed charity"}
                    </p>
                    <p className="text-xs text-stone-500">
                      {donationItemCount(d)} item{donationItemCount(d) === 1 ? "" : "s"} ·{" "}
                      {excluded
                        ? "EXCLUDED"
                        : `user-set FMV ${formatUsd(donationUserValueTotal(d))}`}
                      {d.status === "draft" ? " · draft" : ""}
                    </p>
                  </div>
                  <span className="text-[10px] font-medium uppercase text-stone-400">
                    {flagLabel(d, rollup)}
                  </span>
                </div>
                <StatusBanner
                  excluded={excluded}
                  needsCwa={f.needsCwa}
                  needsReceipt={f.needsReceiptList}
                  sectionA={f.needs8283SectionA}
                  ackKind={d.ackKind}
                />
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 rounded-2xl border border-stone-200 bg-stone-100/80 p-4 text-[11px] leading-relaxed text-stone-600">
        <p className="font-semibold text-stone-700">Legend (DRAFT)</p>
        <p>Basic receipt = under $250 (date/location/name)</p>
        <p>CWA = $250+ must explicitly describe property</p>
        <p>You set FMV. Not tax advice. We do not file 8283.</p>
      </div>
    </AppShell>
  );
}

function StatusBanner({
  excluded,
  needsCwa,
  needsReceipt,
  sectionA,
  ackKind,
}: {
  excluded: boolean;
  needsCwa: boolean;
  needsReceipt: boolean;
  sectionA: boolean;
  ackKind: Donation["ackKind"];
}) {
  if (excluded) {
    return (
      <p className="mt-2 rounded-lg bg-rose-50 px-2 py-1.5 text-xs text-rose-900">
        Appraisal wall · §B + Part V
      </p>
    );
  }
  if (sectionA) {
    return (
      <p className="mt-2 rounded-lg bg-sky-50 px-2 py-1.5 text-xs text-sky-900">
        §A awareness · discuss preparer
      </p>
    );
  }
  if (needsCwa) {
    return (
      <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-950">
        Needs CWA (describe property)
      </p>
    );
  }
  if (needsReceipt) {
    return (
      <p className="mt-2 rounded-lg bg-stone-100 px-2 py-1.5 text-xs text-stone-700">
        Needs basic receipt + item list
      </p>
    );
  }
  if (ackKind === "cwa_describe_property") {
    return (
      <p className="mt-2 rounded-lg border border-stone-200 px-2 py-1.5 text-xs text-stone-600">
        CWA on file
      </p>
    );
  }
  if (ackKind === "basic_receipt") {
    return (
      <p className="mt-2 rounded-lg border border-stone-200 px-2 py-1.5 text-xs text-stone-600">
        Basic receipt on file
      </p>
    );
  }
  return (
    <p className="mt-2 rounded-lg border border-stone-200 px-2 py-1.5 text-xs text-stone-600">
      Records look complete for this stub
    </p>
  );
}

function formatDate(iso: string) {
  try {
    return new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}
