"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { YearRollupBanner } from "@/components/AwarenessBanners";
import type { YearRollup } from "@/lib/flags";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/Nav";
import { SoftAwarenessBanners, AppraisalWallStub } from "@/components/AwarenessBanners";
import { formatUsd } from "@/components/Money";
import { CATEGORY_LABELS, suggestFmv, midRange } from "@/lib/fmv";
import type { Donation, DonationItem, ItemCategory, Condition } from "@/lib/types";

function blankItem(category: ItemCategory = "clothing"): DonationItem {
  const s = category === "cash" ? null : suggestFmv(category, 1);
  return {
    id: `tmp-${Math.random().toString(36).slice(2, 10)}`,
    description: category === "cash" ? "Cash gift" : "",
    category,
    qty: 1,
    condition: category === "cash" ? "n_a" : "good_used_or_better",
    fmvLow: s?.low ?? null,
    fmvHigh: s?.high ?? null,
    fmvSource:
      category === "cash"
        ? "Cash — face amount (user-entered)"
        : s?.source ?? null,
    fmvSourceUrl: null,
    userValue: s ? midRange(s) : null,
    valueSetAt: null,
    valueMethod: null,
    iSetThisValue: false,
    photoFilenames: [],
    excludedAppraisal: false,
  };
}

export default function ReviewPage() {
  return (
    <Suspense
      fallback={
        <AppShell hideNav>
          <p className="text-sm text-stone-500">Loading review…</p>
        </AppShell>
      }
    >
      <ReviewInner />
    </Suspense>
  );
}

function ReviewInner() {
  const sp = useSearchParams();
  const id = sp.get("id");
  const router = useRouter();
  const [donation, setDonation] = useState<Donation | null>(null);
  const [items, setItems] = useState<DonationItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rollup, setRollup] = useState<YearRollup | null>(null);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/donations/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.donation) {
          setError("Donation not found");
          return;
        }
        setDonation(data.donation);
        fetch(`/api/donations?year=${data.donation.taxYear}`)
          .then((r) => r.json())
          .then((y) => setRollup(y.rollup || null))
          .catch(() => {});
        const list = data.donation.items?.length
          ? data.donation.items
          : [blankItem()];
        setItems(list);
        setActiveIdx(0);
      });
  }, [id]);

  const item = items[activeIdx] || null;

  const showWall = useMemo(() => {
    if (!item || item.category === "cash" || item.excludedAppraisal) return false;
    return (Number(item.userValue) || 0) > 5000;
  }, [item]);

  function patchActive(patch: Partial<DonationItem>) {
    setItems((prev) =>
      prev.map((it, i) => (i === activeIdx ? { ...it, ...patch } : it))
    );
  }

  function addItem(category: ItemCategory = "clothing") {
    const next = blankItem(category);
    const nextIdx = items.length;
    setItems((prev) => [...prev, next]);
    setActiveIdx(nextIdx);
  }

  function removeActive() {
    if (items.length <= 1) {
      setError("A trip needs at least one item. Void the donation from Vault later if needed.");
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== activeIdx));
    setActiveIdx((idx) => Math.max(0, Math.min(idx, items.length - 2)));
  }

  async function persist(opts: { confirm: boolean }) {
    if (!donation || items.length === 0) return;
    setSaving(true);
    setError(null);

    for (const it of items) {
      if (opts.confirm && it.condition === "below_good" && it.category !== "cash") {
        setError(
          `"${it.description || "Item"}": clothing/household generally needs “good used or better” (Pub 561 awareness).`
        );
        setSaving(false);
        return;
      }
      if (
        opts.confirm &&
        !it.excludedAppraisal &&
        it.category !== "cash" &&
        (Number(it.userValue) || 0) > 5000
      ) {
        setError(
          `"${it.description || "Item"}" is over $5k — mark excluded (appraisal wall) or lower the value.`
        );
        setSaving(false);
        return;
      }
      if (opts.confirm && !it.excludedAppraisal && !it.iSetThisValue) {
        setError(
          `Check “I set this value” on each item (missing: ${it.description || "untitled"}).`
        );
        setSaving(false);
        return;
      }
      if (
        opts.confirm &&
        !it.excludedAppraisal &&
        (it.userValue == null || Number.isNaN(Number(it.userValue)))
      ) {
        setError(`Set a value for: ${it.description || "untitled item"}`);
        setSaving(false);
        return;
      }
    }

    const res = await fetch(`/api/donations/${donation.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        charityName: donation.charityName,
        donatedAt: donation.donatedAt,
        ackKind: donation.ackKind,
        notes: donation.notes,
        confirm: opts.confirm,
        items,
      }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Save failed");
      return;
    }
    setDonation(data.donation);
    setItems(data.donation.items);
    if (opts.confirm) router.push("/vault");
  }

  if (!id) {
    return (
      <AppShell hideNav>
        <p className="text-sm text-stone-500">Missing donation id.</p>
        <Link href="/capture" className="mt-2 inline-block text-sm underline">
          Go to Capture
        </Link>
      </AppShell>
    );
  }

  if (!donation || !item) {
    return (
      <AppShell hideNav>
        <p className="text-sm text-stone-500">{error || "Loading…"}</p>
      </AppShell>
    );
  }

  return (
    <AppShell hideNav>
      <header className="mb-3 flex items-center justify-between">
        <Link href="/" className="text-sm text-stone-500">
          ← Back
        </Link>
        <span className="text-xs text-stone-400">3 — Review trip</span>
      </header>
      <h1 className="mb-1 text-xl font-bold">Review trip</h1>
      <p className="mb-3 text-xs text-stone-500">
        One donation event · {items.length} item{items.length === 1 ? "" : "s"} ·
        mixed types OK
      </p>
      <YearRollupBanner rollup={rollup} />

      {/* Trip-level fields */}
      <div className="mb-3 space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
        <label className="block text-xs font-medium text-stone-500">
          Charity
          <input
            value={donation.charityName}
            onChange={(e) =>
              setDonation({ ...donation, charityName: e.target.value })
            }
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-medium text-stone-500">
            Date
            <input
              type="date"
              value={donation.donatedAt}
              onChange={(e) =>
                setDonation({ ...donation, donatedAt: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-stone-500">
            Ack on file
            <select
              value={donation.ackKind}
              onChange={(e) =>
                setDonation({
                  ...donation,
                  ackKind: e.target.value as Donation["ackKind"],
                })
              }
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="none">None yet</option>
              <option value="basic_receipt">Basic receipt</option>
              <option value="cwa_describe_property">CWA (describe property)</option>
            </select>
          </label>
        </div>
        <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
          ⚠ No IRS EO match in this beta stub — you can still continue.
        </p>
      </div>

      {/* Item tabs */}
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            onClick={() => setActiveIdx(i)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
              i === activeIdx
                ? "bg-stone-900 text-white"
                : "border border-stone-300 bg-white text-stone-700"
            }`}
          >
            {i + 1}. {it.description?.slice(0, 18) || CATEGORY_LABELS[it.category]}
            {it.iSetThisValue || it.excludedAppraisal ? " ✓" : ""}
          </button>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => addItem("clothing")}
          className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
        >
          + Add item
        </button>
        <button
          type="button"
          onClick={() => addItem("cash")}
          className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
        >
          + Cash line
        </button>
        <button
          type="button"
          onClick={removeActive}
          className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800"
        >
          Remove item
        </button>
      </div>

      {/* Active item editor */}
      {item.photoFilenames.length > 0 && (
        <div className="mb-3 flex gap-2 overflow-x-auto">
          {item.photoFilenames.map((fn) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={fn}
              src={`/api/uploads/${fn}`}
              alt=""
              className="h-20 w-20 rounded-xl object-cover bg-stone-100"
            />
          ))}
        </div>
      )}

      <div className="mb-3 space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
        <label className="block text-xs font-medium text-stone-500">
          Category
          <select
            value={item.category}
            onChange={(e) => {
              const category = e.target.value as ItemCategory;
              if (category === "cash") {
                patchActive({
                  category,
                  condition: "n_a",
                  fmvSource: "Cash — face amount (user-entered)",
                  fmvLow: item.userValue,
                  fmvHigh: item.userValue,
                  iSetThisValue: false,
                });
              } else {
                const s = suggestFmv(category, item.qty);
                patchActive({
                  category,
                  condition:
                    item.condition === "n_a"
                      ? "good_used_or_better"
                      : item.condition,
                  fmvLow: s?.low ?? null,
                  fmvHigh: s?.high ?? null,
                  fmvSource: s?.source ?? null,
                  userValue: s ? midRange(s) : item.userValue,
                  iSetThisValue: false,
                });
              }
            }}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          >
            {(Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-stone-500">
          Description
          <input
            value={item.description}
            onChange={(e) => patchActive({ description: e.target.value })}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </label>
        {item.category !== "cash" && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-stone-500">
              Qty
              <input
                type="number"
                min={1}
                value={item.qty}
                onChange={(e) => {
                  const qty = Number(e.target.value) || 1;
                  const s = suggestFmv(item.category, qty);
                  patchActive({
                    qty,
                    iSetThisValue: false,
                    fmvLow: s?.low ?? null,
                    fmvHigh: s?.high ?? null,
                    fmvSource: s?.source ?? null,
                    userValue: s ? midRange(s) : item.userValue,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-stone-500">
              Condition
              <select
                value={item.condition}
                onChange={(e) =>
                  patchActive({ condition: e.target.value as Condition })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              >
                <option value="good_used_or_better">✓ Good used or better</option>
                <option value="below_good">Below good used</option>
                <option value="n_a">N/A</option>
              </select>
            </label>
          </div>
        )}
      </div>

      <div className="mb-3 rounded-2xl border border-stone-900/10 bg-white p-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          Valuation · item {activeIdx + 1}/{items.length}
        </p>
        {item.category === "cash" ? (
          <p className="mt-2 text-sm text-stone-600">
            Cash = face amount. Source: user-entered.
          </p>
        ) : (
          <p className="mt-2 text-sm text-stone-600">
            Thrift FMV range:{" "}
            <span className="font-semibold">
              {formatUsd(item.fmvLow)}–{formatUsd(item.fmvHigh)}
            </span>
            <span className="block text-xs text-stone-400">
              Source: {item.fmvSource || "—"}
            </span>
          </p>
        )}
        <label className="mt-3 block text-xs font-medium text-stone-500">
          Your value
          <input
            type="number"
            min={0}
            step="0.01"
            disabled={item.excludedAppraisal}
            value={item.userValue ?? ""}
            onChange={(e) => {
              const v = e.target.value === "" ? null : Number(e.target.value);
              patchActive({
                userValue: v,
                iSetThisValue: false,
                excludedAppraisal: false,
                ...(item.category === "cash"
                  ? { fmvLow: v, fmvHigh: v }
                  : {}),
              });
            }}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-100"
          />
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="mt-1"
            checked={item.iSetThisValue}
            disabled={item.excludedAppraisal}
            onChange={(e) => patchActive({ iSetThisValue: e.target.checked })}
          />
          <span>
            I set this value.
            <span className="block text-xs font-normal text-stone-500">
              Range + source are informational. You set the recorded FMV. Not a
              deduction.
            </span>
          </span>
        </label>
        {item.excludedAppraisal && (
          <p className="mt-2 rounded-lg bg-rose-100 px-2 py-1.5 text-xs font-medium text-rose-900">
            Marked excluded — needs appraisal (§B + Part V).
          </p>
        )}
      </div>

      {showWall && (
        <div className="mb-3">
          <AppraisalWallStub
            onExclude={() =>
              patchActive({
                excludedAppraisal: true,
                iSetThisValue: false,
                userValue: null,
              })
            }
          />
        </div>
      )}

      <div className="mb-4">
        <SoftAwarenessBanners compact />
      </div>

      {error && (
        <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={() => persist({ confirm: false })}
        className="mb-2 w-full rounded-2xl border border-stone-300 bg-white py-3 text-sm font-semibold disabled:opacity-50"
      >
        Save draft trip
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => persist({ confirm: true })}
        className="mb-2 w-full rounded-2xl bg-stone-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
      >
        Save trip to vault
      </button>
      <p className="text-center text-[11px] text-stone-400">
        DonationFolio · not tax advice · we do not file 8283
      </p>
    </AppShell>
  );
}
