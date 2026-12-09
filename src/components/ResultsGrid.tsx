import { Fragment } from "react";
import { fmtDate } from "@/lib/format";
import { grade, orderSubjects, percentage } from "@/lib/exam-meta";
import type { Paper } from "@/lib/report-card";
import type { TestBlock } from "@/lib/report-card";

const cell = "border border-[#e5e7eb] px-1.5 py-1.5";
const subHead = "border border-[#e5e7eb] px-1.5 py-1.5 text-[9.5px] font-semibold uppercase tracking-tight text-[var(--muted)]";
const headCell =
  "border border-[#e5e7eb] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]";

/**
 * Subjects down the page and every test across it, each with its maximum,
 * marks and percentage. Shared by the printed progress report and the
 * student's page, so they always read the same.
 */
export default function ResultsGrid({ tests }: { tests: TestBlock[] }) {
  const allTests = tests;
  // one row per subject: Hindi (Written) and Hindi (Oral) share the Hindi row,
  // each in its own box, with the two added together beside them
  // GK and General Knowledge are the same subject, written both ways over the years
  const canon = (subject: string) => {
    // "Hindi (Written)", and the older "Hindi Oral" with no brackets
    const m = subject.trim().match(/^(.*?)\s*(?:\(\s*(written|oral)\s*\)|\s(written|oral))$/i);
    const base = (m ? m[1] : subject).trim();
    const raw = (m?.[2] ?? m?.[3] ?? "").toLowerCase();
    const part = raw === "oral" ? "Oral" : raw === "written" ? "Written" : null;
    const key = base.toLowerCase();
    return { base: key === "general knowledge" ? "GK" : key === "mathematics" ? "Maths" : base, part };
  };
  const bases: string[] = [];
  for (const sub of orderSubjects(allTests.flatMap((t) => t.papers.map((p) => p.subject)))) {
    const { base } = canon(sub);
    if (!bases.includes(base)) bases.push(base);
  }

  const failed = (p: Paper | undefined) =>
    Boolean(p && p.pass !== null && p.obtained !== null && p.obtained < p.pass);

  // The column heads carry the usual maximum — Written (20), Oral (10), Total (30).
  // A cell shows only the mark; where its own maximum is not the usual one
  // (Drawing out of 10 beside Hindi out of 30) the maximum is written beside it.
  const partsOf = (t: TestBlock, base: string) => {
    const mine = t.papers.filter((x) => canon(x.subject).base === base);
    return {
      one: mine.find((x) => canon(x.subject).part === null),
      w: mine.find((x) => canon(x.subject).part === "Written"),
      o: mine.find((x) => canon(x.subject).part === "Oral"),
    };
  };
  const usual = (values: number[]) => {
    const n = new Map<number, number>();
    for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
    let best: number | null = null;
    for (const [v, c] of n) if (best === null || c > n.get(best)! || (c === n.get(best) && v > best)) best = v;
    return best;
  };
  const usualMax = (t: TestBlock) => {
    const ws: number[] = [], os: number[] = [], ts: number[] = [];
    for (const b of bases) {
      const { one, w, o } = partsOf(t, b);
      if (w) ws.push(w.max);
      if (o) os.push(o.max);
      const all = [one, w, o].filter((x): x is Paper => Boolean(x));
      if (all.length) ts.push(all.reduce((n, x) => n + x.max, 0));
    }
    return { W: usual(ws), O: usual(os), T: usual(ts) };
  };
  const mark = (p: Paper | undefined, usualMaxHere: number | null) => {
    if (!p) return "—";
    if (p.isAbsent) return "Ab";
    if (p.obtained === null) return <span className="text-[var(--faint)]">—</span>;
    return <>{p.obtained}{p.max !== usualMaxHere && <span className="text-[var(--faint)]"> / {p.max}</span>}</>;
  };

  // four tests to a table, tables stacked: every test is on the page and in the
  // print, nothing runs off the edge however many tests the year has
  const PER_TABLE = 4;
  const chunks: TestBlock[][] = [];
  for (let i = 0; i < tests.length; i += PER_TABLE) chunks.push(tests.slice(i, i + PER_TABLE));

  return (
    <div>
      {chunks.map((graded, ci) => (
      <div key={ci} className="overflow-x-auto break-inside-avoid">
      <table className="mb-4 w-full min-w-[640px] table-fixed border-collapse text-[11.5px] print:min-w-0">
        <colgroup>
          <col style={{ width: "13%" }} />
          {graded.flatMap((t) => [0, 1, 2].map((k) => <col key={`${t.key}${k}`} />))}
        </colgroup>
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
            {graded.map((t) => {
              const u = usualMax(t);
              const short = (name: string, m: number | null) => (m === null ? name : `${name} (${m})`);
              return (
                <Fragment key={t.key}>
                  <th className={`${subHead} border-l-2 border-l-[#d4d4e0] text-right`}>{short("W", u.W)}</th>
                  <th className={`${subHead} text-right`}>{short("O", u.O)}</th>
                  <th className={`${subHead} text-right`}>{short("T", u.T)}</th>
                </Fragment>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {bases.map((base) => (
            <tr key={base}>
              <td className={`${cell} whitespace-nowrap`}>{base}</td>
              {graded.map((t) => {
                const { one, w, o } = partsOf(t, base);
                const u = usualMax(t);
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
                      {mark(w, u.W)}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right tabular-nums ${failed(o) ? "text-[var(--bad)]" : ""}`}>
                      {mark(o, u.O)}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right font-medium tabular-nums ${failed(one) ? "text-[var(--bad)]" : ""}`}>
                      {absentAll ? "Ab"
                        : got.length
                          ? <>{tobt}{tmax !== u.T && <span className="font-normal text-[var(--faint)]"> / {tmax}</span>}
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
      ))}
      <p className="mb-3 text-[10.5px] text-[var(--muted)]">
        W = Written, O = Oral, T = Total. The number in brackets is the usual maximum for that column;
        a mark with a different maximum shows it beside the mark.
      </p>
    </div>
  );
}
