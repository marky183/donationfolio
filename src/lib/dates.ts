/** All default dates + tax-year assignment use America/Denver. */
export const APP_TZ = "America/Denver";

/** YYYY-MM-DD for `now` as seen in Denver. */
export function denverToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function denverYear(now: Date = new Date()): number {
  return Number(denverToday(now).slice(0, 4));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Tax year = calendar year of the (Denver-local) donation date. */
export function taxYearForDate(isoDate: string): number {
  return Number(isoDate.slice(0, 4));
}
