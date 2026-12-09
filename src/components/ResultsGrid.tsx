import { Fragment } from "react";
import { fmtDate } from "@/lib/format";
import { grade, orderSubjects, percentage, splitPaper, usesNewMarking } from "@/lib/exam-meta";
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
  const found: string[] = [];
  for (const t of graded) {
    for (const p of t.papers) if (!found.includes(p.subject)) found.push(p.subject);
  }
  const newScheme = graded.some((t) => usesNewMarking(t.date));
  const subjects = newScheme ? orderSubjects(found) : found;
  const hasPair = (base: string) =>
    subjects.includes(`${base} (Written)`) && subjects.includes(`${base} (Oral)`);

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
                <th className={`${headCell} border-l-2 border-l-[#d4d4e0] text-right`}>Max</th>
                <th className={`${headCell} text-right`}>Obt</th>
                <th className={`${headCell} text-right`}>%</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {subjects.map((sub) => {
            const { base, part } = splitPaper(sub);
            const closesPair = newScheme && part === "Oral" && hasPair(base);
            return (
            <Fragment key={sub}>
            <tr>
              <td className={`${cell} whitespace-nowrap`}>{sub}</td>
              {graded.map((t) => {
                const p = t.papers.find((x) => x.subject === sub);
                const pct = p && p.obtained !== null ? percentage(p.obtained, p.max) : null;
                const failed = p && p.pass !== null && p.obtained !== null
                  && p.obtained < p.pass;
                return (
                  <Fragment key={t.key}>
                    <td className={`${cell} border-l-2 border-l-[#d4d4e0] text-right tabular-nums`}>
                      {p ? p.max : "—"}
                    </td>
                    <td className={`${cell} text-right tabular-nums ${failed ? "text-[var(--bad)]" : ""}`}>
                      {!p ? "—"
                        : p.isAbsent ? "Ab"
                        : p.obtained === null
                          ? <span className="text-[var(--faint)]">—</span>
                          : p.obtained}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {pct === null ? "—" : `${pct}%`}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
            {closesPair && (
              <tr className="bg-[#fafaff]">
                <td className={`${cell} whitespace-nowrap font-medium`}>{base} total</td>
                {graded.map((t) => {
                  const two = t.papers.filter((x) =>
                    x.subject === `${base} (Written)` || x.subject === `${base} (Oral)`);
                  if (two.length === 0 || !usesNewMarking(t.date))
                    return (
                      <Fragment key={t.key}>
                        <td className={`${cell} border-l-2 border-l-[#d4d4e0] text-right`}>—</td>
                        <td className={`${cell} text-right`}>—</td>
                        <td className={`${cell} text-right`}>—</td>
                      </Fragment>
                    );
                  const tmax = two.reduce((n, x) => n + x.max, 0);
                  const got = two.filter((x) => x.obtained !== null);
                  const tobt = got.reduce((n, x) => n + (x.obtained ?? 0), 0);
                  const absentAll = two.every((x) => x.isAbsent);
                  return (
                    <Fragment key={t.key}>
                      <td className={`${cell} border-l-2 border-l-[#d4d4e0] text-right font-medium tabular-nums`}>{tmax}</td>
                      <td className={`${cell} text-right font-medium tabular-nums`}>
                        {absentAll ? "Ab" : got.length ? tobt : "—"}
                      </td>
                      <td className={`${cell} text-right font-medium tabular-nums`}>
                        {got.length ? `${percentage(tobt, tmax)}%` : "—"}
                      </td>
                    </Fragment>
                  );
                })}
              </tr>
            )}
            </Fragment>
            );
          })}
          <tr className="bg-[#fafaff] font-semibold">
            <td className={cell}>Total</td>
            {graded.map((t) => {
              const pct = t.graded > 0 && t.max > 0
                ? percentage(t.obtained, t.max) : null;
              return (
                <Fragment key={t.key}>
                  <td className={`${cell} border-l-2 border-l-[#d4d4e0] text-right tabular-nums`}>
                    {t.graded > 0 ? t.max : "—"}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {t.graded > 0 ? t.obtained : "—"}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {pct === null ? "—" : `${pct}%`}
                  </td>
                </Fragment>
              );
            })}
          </tr>
          <tr>
            <td className={`${cell} text-[var(--muted)]`}>Grade</td>
            {graded.map((t) => {
              const pct = t.graded > 0 && t.max > 0
                ? percentage(t.obtained, t.max) : null;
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
