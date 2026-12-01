import { toISODate } from "./format";

/** The date ranges offered as one-click filters. Weeks run Monday to Sunday. */
export function periodRange(key: string, now = new Date()): { from: string; to: string } {
  const day = (y: number, m: number, d: number) => toISODate(new Date(y, m, d));
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const monday = d - ((now.getDay() + 6) % 7);
  switch (key) {
    case "today": return { from: day(y, m, d), to: day(y, m, d) };
    case "this-week": return { from: day(y, m, monday), to: day(y, m, monday + 6) };
    case "last-week": return { from: day(y, m, monday - 7), to: day(y, m, monday - 1) };
    case "this-month": return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    default: return { from: day(y, m - 1, 1), to: day(y, m, 0) };
  }
}

/** First and last day of a YYYY-MM month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  return { from: toISODate(new Date(y, m - 1, 1)), to: toISODate(new Date(y, m, 0)) };
}
