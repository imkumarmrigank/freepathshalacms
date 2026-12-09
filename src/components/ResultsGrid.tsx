import { Fragment } from "react";
import { fmtDate } from "@/lib/format";
import { grade, orderSubjects, percentage } from "@/lib/exam-meta";
import type { Paper } from "@/lib/report-card";
import type { TestBlock } from "@/lib/report-card";

const cell = "border border-[#e5e7eb] px-2.5 py-1.5";
const headCell =
  "border border-[#e5e7eb] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]";

/**
 * Subjects down the page and every test across it, each with its maximum,
 * marks and percentage. Shared by the printed progress report and the
 * student's page, so they always read the same.
 */
export default function ResultsGrid({ tests }: { tests: TestBlock[] }) {
  const graded = tests;
  // one row per subject: Hindi (Written) and Hindi (Oral) share the Hindi row,
  // each in its own box, with the two added together beside them
  // GK and General Knowledge are the same subject, written both ways over the years
  const canon = (subject: string) => {
    // "Hindi (Written)", and the older "Hindi Oral" with no brackets
    const m = subject.trim().match(/^(.*?)\s*(?:\(\s*(written|oral)\s*\)|\s(written|oral))$/i);
    const base = (m ? m[1] : subject).trim();
    const raw = (m?.[2] ?? m?.[3] ?? "").toLowerCase();
    const part = raw === "oral" ? "Oral" : raw === "written" ? "Written" : null;
    return { base: base.toLowerCase() === "general knowledge" ? "GK" : base, part };
  };
  const bases: string[] = [];
  for (const sub of orderSubjects(graded.flatMap((t) => t.papers.map((p) => p.subject)))) {
    const { base } = canon(sub);
    if (!bases.includes(base)) bases.push(base);
  }

  const box = (p: Paper | undefined) => {
    if (!p) return "—";
    if (p.isAbsent) return "Ab";
    if (p.obtained === null) return <span className="text-[var(--faint)]">—</span>;
    return <>{p.obtained}<span className="text-[var(--faint)]"> / {p.max}</span></>;
  };
  const failed = (p: Paper | undefined) =>
    Boolean(p && p.pass !== null && p.obtained !== null && p.obtained < p.pass);

  return (
    <div className="overflow-x-auto">
      <table className="mb-5 w-full border-collapse text-[11.5px]">
        <thead>
          <tr className="bg-[#fafaff]">
            <th className={`${headCell} text-left`} rowSpan={2}>Subject</th>
            {graded.map((t) => (
              <th key={t.key} colSpan={3}
                className={`${headCell} border-l-2 border-l-[#d4d4e0] text-center`}>
                {t.title}
                <span className="block font-normal normal-case tracking-normal">
                  {fmtDate(t.date)}
                </span>
              </th>
            ))}
          </tr>
          <tr className="bg-[#fafaff]">
            {graded.map((t) => (
              <Fragment key={t.key}>
                <th className={`${headCell} border-l-2 border-l-[#d4d4e0] text-right`}>Written</th>
                <th className={`${headCell} text-right`}>Oral</th>
                <th className={`${headCell} text-right`}>Total</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {bases.map((base) => (
            <tr key={base}>
              <td className={`${cell} whitespace-nowrap`}>{base}</td>
              {graded.map((t) => {
                const mine = t.papers.filter((x) => canon(x.subject).base === base);
                const one = mine.find((x) => canon(x.subject).part === null);
                const w = mine.find((x) => canon(x.subject).part === "Written");
                const o = mine.find((x) => canon(x.subject).part === "Oral");
                const parts = [one, w, o].filter((x): x is Paper => Boolean(x));
                const left = "border-l-2 border-l-[#d4d4e0]";
                if (parts.length === 0)
                  return (
                    <Fragment key={t.key}>
                      <td className={`${cell} ${left} text-right`}>—</td>
                      <td className={`${cell} text-right`}>—</td>
                      <td className={`${cell} text-right`}>—</td>
                    </Fragment>
                  );
                const tmax = parts.reduce((n, x) => n + x.max, 0);
                const got = parts.filter((x) => x.obtained !== null);
                const tobt = got.reduce((n, x) => n + (x.obtained ?? 0), 0);
                const absentAll = parts.every((x) => x.isAbsent);
                const pct = got.length ? percentage(tobt, tmax) : null;
                return (
                  <Fragment key={t.key}>
                    <td className={`${cell} ${left} whitespace-nowrap text-right tabular-nums ${failed(w) ? "text-[var(--bad)]" : ""}`}>
                      {w ? box(w) : "—"}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right tabular-nums ${failed(o) ? "text-[var(--bad)]" : ""}`}>
                      {o ? box(o) : "—"}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right font-medium tabular-nums ${failed(one) ? "text-[var(--bad)]" : ""}`}>
                      {absentAll ? "Ab"
                        : got.length
                          ? <>{tobt}<span className="font-normal text-[var(--faint)]"> / {tmax}</span>
                              {pct !== null && <span className="block text-[10.5px] font-normal text-[var(--muted)]">{pct}%</span>}</>
                          : <span className="text-[var(--faint)]">—</span>}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
          <tr className="bg-[#fafaff] font-semibold">
            <td className={cell}>Total</td>
            {graded.map((t) => {
              const pct = t.graded > 0 && t.max > 0 ? percentage(t.obtained, t.max) : null;
              return (
                <Fragment key={t.key}>
                  <td colSpan={2} className={`${cell} border-l-2 border-l-[#d4d4e0] text-right text-[var(--muted)]`}>
                    {pct === null ? "" : `${pct}%`}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {t.graded > 0 ? <>{t.obtained}<span className="font-normal text-[var(--faint)]"> / {t.max}</span></> : "—"}
                  </td>
                </Fragment>
              );
            })}
          </tr>
          <tr>
            <td className={`${cell} text-[var(--muted)]`}>Grade</td>
            {graded.map((t) => {
              const pct = t.graded > 0 && t.max > 0 ? percentage(t.obtained, t.max) : null;
              return (
                <td key={t.key} colSpan={3}
                  className={`${cell} border-l-2 border-l-[#d4d4e0] text-right font-medium`}>
                  {pct === null ? "—" : grade(pct)}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
