import { fmtDate } from "./format";

/** A child who is on the roll again after having been taken off it. */
export type Recovery = {
  /** YYYY-MM-DD they came back */
  on: string | null;
  /** what they had been; null where the return was made before it was recorded */
  from: string | null;
};

const WAS: Record<string, string> = {
  suspended: "suspended", dropped: "dropped out", inactive: "inactive",
  graduated: "passed out", transferred: "transferred",
};

/** "was suspended, back on 12 Nov 2026" */
export function recoveryDetail(r: Recovery) {
  const was = r.from ? `was ${WAS[r.from] ?? r.from}, ` : "";
  return `${was}back on ${r.on ? fmtDate(r.on) : "an unrecorded date"}`;
}

/** What a table cell or an exported file says; blank for everyone else. */
export const recoveryCell = (r: Recovery | null | undefined) =>
  r ? `Recovered (${recoveryDetail(r)})` : "";
