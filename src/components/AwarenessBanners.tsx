/** Soft awareness-tier awareness banners — DRAFT, not tax advice. */

export function SoftAwarenessBanners({ compact }: { compact?: boolean }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
        Soft helper banners (DRAFT — not tax advice)
      </h3>
      <Banner
        tone="gray"
        title="Under $250"
        body="Keep basic charity receipt (date / location / name) + your written item list. You set FMV (thrift/resale)."
        compact={compact}
      />
      <Banner
        tone="amber"
        title="$250–$500 · CWA"
        body="Obtain a contemporaneous written acknowledgment that explicitly describes the property. Keep how-you-valued records."
        compact={compact}
      />
      <Banner
        tone="sky"
        title="$500–$5k · §A awareness"
        body="Form 8283 Section A awareness — discuss with preparer. DonationFolio does not file."
        compact={compact}
      />
      <Banner
        tone="rose"
        title="Over $5k · hard wall"
        body="Qualified appraisal + Form 8283 Section B + donee Part V required. Cannot type through — exclude / needs appraisal."
        compact={compact}
      />
    </section>
  );
}

export function HomeTierAlerts(props: {
  missingReceipt: number;
  missingCwa: number;
  sectionA: number;
  appraisalExcluded: number;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-stone-700">
        Compliance alerts <span className="font-normal text-stone-400">(DRAFT)</span>
      </h2>
      <Banner
        tone="gray"
        title="Under $250"
        body={`${props.missingReceipt} gift${props.missingReceipt === 1 ? "" : "s"} missing basic charity receipt + your item list.`}
      />
      <Banner
        tone="amber"
        title="$250–$500 · CWA"
        body={`${props.missingCwa} missing contemporaneous written acknowledgment that describes the property.`}
      />
      <Banner
        tone="sky"
        title="$500–$5k · §A awareness"
        body={
          props.sectionA > 0
            ? `Noncash over $500 — Form 8283 Section A. We do not file; discuss with preparer. (${props.sectionA})`
            : "Noncash over $500 — Form 8283 Section A. We do not file; discuss with preparer."
        }
      />
      <Banner
        tone="rose"
        title="Over $5k · appraisal wall"
        body={`${props.appraisalExcluded} excluded. Needs qualified appraisal + Form 8283 Section B + donee Part V.`}
      />
    </section>
  );
}

function Banner({
  tone,
  title,
  body,
  compact,
}: {
  tone: "gray" | "amber" | "sky" | "rose";
  title: string;
  body: string;
  compact?: boolean;
}) {
  const tones = {
    gray: "border-stone-200 bg-stone-100 text-stone-800",
    amber: "border-amber-200 bg-amber-50 text-amber-950",
    sky: "border-sky-200 bg-sky-50 text-sky-950",
    rose: "border-rose-200 bg-rose-50 text-rose-950",
  };
  return (
    <div className={`rounded-xl border px-3 ${compact ? "py-2" : "py-2.5"} ${tones[tone]}`}>
      <p className="text-xs font-semibold">
        <span aria-hidden>⚠ </span>
        {title}
      </p>
      <p className={`mt-0.5 text-xs leading-snug opacity-90 ${compact ? "line-clamp-2" : ""}`}>
        {body}
      </p>
    </div>
  );
}

export function AppraisalWallStub({
  onExclude,
}: {
  onExclude: () => void;
}) {
  return (
    <div className="rounded-xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950">
      <p className="text-sm font-bold">Over $5,000 — appraisal wall (stub)</p>
      <p className="mt-1 text-xs leading-relaxed">
        Noncash gifts over $5,000 generally need a qualified appraisal, Form 8283
        Section B, and donee signature on Part V. DonationFolio does not obtain
        appraisals, file 8283, or give tax advice. You cannot type through this
        value into the vault as an ordinary entry.
      </p>
      <button
        type="button"
        onClick={onExclude}
        className="mt-3 w-full rounded-lg bg-rose-900 px-3 py-2 text-sm font-medium text-white"
      >
        Mark excluded — needs appraisal
      </button>
    </div>
  );
}

/** Phase 2: tax-year rollup across all trips (awareness only; discuss with your preparer). */
export function YearRollupBanner({ rollup }: { rollup: import("@/lib/flags").YearRollup | null }) {
  if (!rollup) return null;
  const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const walled = rollup.groups.filter((g) => g.overWall);
  return (
    <section className="mb-4 space-y-2">
      <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-xs text-stone-700">
        <p className="font-semibold">
          {rollup.taxYear} noncash total (all trips): {usd(rollup.noncashTotal)}
        </p>
        <p className="mt-0.5 opacity-90">
          {rollup.sectionA
            ? "Over $500 for the year → Form 8283 Section A awareness. Discuss with your preparer; we don't file."
            : "Year total is $500 or less so far. The Section A awareness flag turns on once the year passes $500."}
        </p>
      </div>
      {walled.map((g) => (
        <div key={g.category} className="rounded-xl border-2 border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-950">
          <p className="font-bold">
            Appraisal wall · similar items “{g.category}” {usd(g.total)} across {g.donationIds.length} trip(s)
          </p>
          <p className="mt-0.5">
            A group of similar items over $5,000 for the year (or an item you excluded) → qualified appraisal, Form 8283
            Section B and donee Part V awareness. Discuss with your preparer. DonationFolio doesn&apos;t get appraisals or file.
          </p>
        </div>
      ))}
    </section>
  );
}
