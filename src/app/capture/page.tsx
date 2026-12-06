"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/Nav";
import { denverToday, taxYearForDate } from "@/lib/dates";

type Kind = "noncash" | "cash";

export default function CapturePage() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("noncash");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [cashAmount, setCashAmount] = useState("");
  const [charityName, setCharityName] = useState("");
  const [donatedAt, setDonatedAt] = useState(
    () => denverToday()
  );
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("clothing");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  function onPick(list: FileList | null) {
    if (!list?.length) return;
    const next = [...files, ...Array.from(list)].slice(0, 8);
    setFiles(next);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
  }

  async function uploadAll(): Promise<string[]> {
    const names: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const fd = new FormData();
      fd.append("file", files[i]);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      names.push(data.filename);
      setProgress(Math.round(((i + 1) / files.length) * 100));
    }
    return names;
  }

  async function continueToReview() {
    setError(null);
    if (kind === "noncash" && files.length === 0 && !description.trim()) {
      setError("Add a photo or a short description to continue.");
      return;
    }
    if (kind === "cash" && !(Number(cashAmount) > 0)) {
      setError("Enter the cash gift face amount.");
      return;
    }

    setUploading(true);
    setProgress(files.length ? 5 : 100);
    try {
      const photoFilenames = files.length ? await uploadAll() : [];
      const res = await fetch("/api/donations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          taxYear: taxYearForDate(donatedAt),
          donatedAt,
          charityName,
          description:
            description ||
            (kind === "cash" ? "Cash gift" : "Donated item"),
          category: kind === "cash" ? "cash" : category,
          cashAmount: kind === "cash" ? Number(cashAmount) : undefined,
          photoFilenames,
        }),
      });
      if (!res.ok) throw new Error("Could not create donation");
      const data = await res.json();
      router.push(`/review?id=${data.donation.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setUploading(false);
    }
  }

  return (
    <AppShell hideNav>
      <header className="mb-4 flex items-center justify-between">
        <Link href="/" className="text-sm text-stone-500">
          ← Cancel
        </Link>
        <span className="text-xs text-stone-400">2 — Capture</span>
      </header>
      <h1 className="mb-4 text-xl font-bold">Add donation — Capture</h1>

      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="mb-3 flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white px-4 py-10 text-stone-600"
      >
        <span className="text-3xl" aria-hidden>
          📷
        </span>
        <span className="text-sm font-medium">Take photo or choose from library</span>
        <span className="text-xs text-stone-400">Up to 8 images · multi-item trip OK</span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => onPick(e.target.files)}
      />

      {previews.length > 0 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {previews.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={src}
              alt=""
              className="h-20 w-20 shrink-0 rounded-xl object-cover"
            />
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setKind("noncash")}
          className={`rounded-full px-3 py-1.5 text-sm font-medium ${
            kind === "noncash"
              ? "bg-stone-900 text-white"
              : "bg-white border border-stone-300 text-stone-700"
          }`}
        >
          📦 Noncash items
        </button>
        <button
          type="button"
          onClick={() => setKind("cash")}
          className={`rounded-full px-3 py-1.5 text-sm font-medium ${
            kind === "cash"
              ? "bg-stone-900 text-white"
              : "bg-white border border-stone-300 text-stone-700"
          }`}
        >
          $ Cash gift
        </button>
        <span className="text-xs text-stone-400">ℹ Add more items on Review</span>
      </div>

      <div className="mb-4 space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
        <label className="block text-xs font-medium text-stone-500">
          Charity name
          <input
            value={charityName}
            onChange={(e) => setCharityName(e.target.value)}
            placeholder="e.g. Goodwill Industries"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-xs font-medium text-stone-500">
          Donation date
          <input
            type="date"
            value={donatedAt}
            onChange={(e) => setDonatedAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </label>
        {kind === "noncash" ? (
          <>
            <label className="block text-xs font-medium text-stone-500">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              >
                <option value="clothing">Clothing</option>
                <option value="household">Household</option>
                <option value="furniture">Furniture</option>
                <option value="electronics">Electronics</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-stone-500">
              Description (optional if you have photos)
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Men's gray sweater"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </label>
          </>
        ) : (
          <label className="block text-xs font-medium text-stone-500">
            Cash amount (face value)
            <input
              type="number"
              min="0"
              step="0.01"
              value={cashAmount}
              onChange={(e) => setCashAmount(e.target.value)}
              placeholder="0.00"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
        )}
      </div>

      {uploading && (
        <div className="mb-3 rounded-xl border border-stone-200 bg-white p-3">
          <div className="mb-1 flex justify-between text-xs text-stone-500">
            <span>Uploading…</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100">
            <div
              className="h-full bg-stone-900 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <Link
          href="/"
          className="flex-1 rounded-2xl border border-stone-300 bg-white py-3 text-center text-sm font-semibold"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={uploading}
          onClick={continueToReview}
          className="flex-1 rounded-2xl bg-stone-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          Continue to review →
        </button>
      </div>
    </AppShell>
  );
}
