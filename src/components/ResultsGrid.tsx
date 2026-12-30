import { Fragment } from "react";
import { fmtDate } from "@/lib/format";
import { grade, orderSubjects, percentage, usesNewMarking } from "@/lib/exam-meta";
import type { Paper, TestBlock } from "@/lib/report-card";

const cell = "border border-[#e5e7eb] px-1 py-1";
const subHead = "border border-[#e5e7eb] px-0.5 py-1 text-[8.5px] font-semibold uppercase tracking-tight text-[var(--muted)]";
const headCell =
  "border border-[#e5e7eb] px-1 py-1 text-[9px] font-semibold uppercase tracking-tight text-[var(--muted)]";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];
/** April, August and December are the promotional tests: T1, T2 and T3. */
const PROMOTIONAL_TERM: Record<number, string> = { 4: "T1", 8: "T2", 12: "T3" };

/** "07 Dec" — the year is already in the heading of the report. */
const shortDate = (d: string) => fmtDate(d).slice(0, 6);

/** T1, T2 or T3 for the April, August and December tests; otherwise the test's own name. */
export function termLabel(t: { title: string; date: string }): string {
  const hit = MONTH_NAMES.findIndex((n) => new RegExp(`\\b${n}\\b`, "i").test(t.title));
  const month = hit >= 0 ? hit + 1 : Number(t.date.slice(5, 7));
  return PROMOTIONAL_TERM[month] ?? t.title;
}

type Slot = { key: string; test?: TestBlock; head: string; sub: string };

/**
 * Subjects down the page and the months of the session across it. Every session
 * has a column for every month — Jan Feb Mar T1 (April), May Jun Jul T2 (August),
 * Sep Oct Nov T3 (December) — whether or not a test was held.
 * Shared by the printed progress report and the student's page.
 */
export default function ResultsGrid({
  tests, sessionStart, sessionEnd,
}: { tests: TestBlock[]; sessionStart?: string | null; sessionEnd?: string | null }) {
  // ------------------------------------------------------------- the columns
  // One column for every month of the session, in order, whether or not a test
  // was held; April, August and December are the promotional tests T1, T2, T3.
  const slots: Slot[] = [];
  if (sessionStart && sessionEnd) {
    let y = Number(sessionStart.slice(0, 4)), m = Number(sessionStart.slice(5, 7));
    let lastY = Number(sessionEnd.slice(0, 4)), lastM = Number(sessionEnd.slice(5, 7));
    // a session inside one calendar year is shown January to December, so the
    // card always reads the same way; an older April-to-March session keeps its own months
    if (y === lastY) { m = 1; lastM = 12; }
    // and so is one that opens in the middle of the December before
    else if (lastY === y + 1 && m === 12 && lastM === 12) { y = lastY; m = 1; }
    const claimed = new Set<string>();
    // the month a test belongs to: the one in its name if it has one ("November",
    // "Monthly May Exam"), since a test is sometimes dated a few weeks off;
    // otherwise the month of its date
    const months: string[] = [];
    for (let yy = y, mm = m; yy < lastY || (yy === lastY && mm <= lastM); ) {
      months.push(`${yy}-${String(mm).padStart(2, "0")}`);
      if (++mm > 12) { mm = 1; yy++; }
    }
    const monthOf = (t: TestBlock) => {
      const hit = MONTH_NAMES.findIndex((n) => new RegExp(`\\b${n}\\b`, "i").test(t.title));
      if (hit >= 0) {
        const named = months.find((k) => Number(k.slice(5, 7)) === hit + 1);
        if (named) return named;
      }
      return t.date.slice(0, 7);
    };
    while (y < lastY || (y === lastY && m <= lastM)) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      const term = PROMOTIONAL_TERM[m];
      const head = term ? term : MONTH_NAMES[m - 1].slice(0, 3);
      const inMonth = tests.filter((t) => monthOf(t) === ym);
      if (inMonth.length === 0) slots.push({ key: `m${ym}`, head, sub: term ? MONTH_NAMES[m - 1].slice(0, 3) : "" });
      for (const t of inMonth) { claimed.add(t.key); slots.push({ key: t.key, test: t, head, sub: shortDate(t.date) }); }
      if (++m > 12) { m = 1; y++; }
    }
    // a test dated outside the session's months is still shown, at the end
    for (const t of tests) if (!claimed.has(t.key))
      slots.push({ key: t.key, test: t, head: t.title, sub: shortDate(t.date) });
  } else {
    for (const t of tests) slots.push({ key: t.key, test: t, head: t.title, sub: shortDate(t.date) });
  }

  // ------------------------------------------------------------ the subjects
  // GK and General Knowledge, Maths and Mathematics, are the same subject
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
  for (const sub of orderSubjects(tests.flatMap((t) => t.papers.map((p) => p.subject)))) {
    const { base } = canon(sub);
    if (!bases.includes(base)) bases.push(base);
  }

  const partsOf = (t: TestBlock | undefined, base: string) => {
    const mine = (t?.papers ?? []).filter((x) => canon(x.subject).base === base);
    return {
      one: mine.find((x) => canon(x.subject).part === null),
      w: mine.find((x) => canon(x.subject).part === "Written"),
      o: mine.find((x) => canon(x.subject).part === "Oral"),
    };
  };
  const failed = (p: Paper | undefined) =>
    Boolean(p && p.pass !== null && p.obtained !== null && p.obtained < p.pass);

  const optional = new Set(tests.flatMap((t) => t.papers.filter((p) => p.optional)
    .map((p) => canon(p.subject).base)));

  // The column heads carry the usual maximum — W (20), O (10), T (30). A cell
  // shows only the mark; where its own maximum is not the usual one the
  // maximum is written beside it.
  const usual = (values: number[]) => {
    const n = new Map<number, number>();
    for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
    let best: number | null = null;
    for (const [v, c] of n) if (best === null || c > n.get(best)! || (c === n.get(best) && v > best)) best = v;
    return best;
  };
  const usualMax = (t: TestBlock | undefined) => {
    const ws: number[] = [], os: number[] = [], ts: number[] = [];
    if (t) for (const b of bases) {
      const { one, w, o } = partsOf(t, b);
      if (w) ws.push(w.max);
      if (o) os.push(o.max);
      const all = [one, w, o].filter((x): x is Paper => Boolean(x));
      if (all.length) ts.push(all.reduce((n, x) => n + x.max, 0));
    }
    return { W: usual(ws), O: usual(os), T: usual(ts) };
  };
  const mark = (p: Paper | undefined, usualHere: number | null) => {
    if (!p) return "—";
    if (p.isAbsent) return "Ab";
    if (p.obtained === null) return <span className="text-[var(--faint)]">—</span>;
    return <>{p.obtained}</>;
  };
  const short = (name: string, m: number | null) => (m === null ? name : `${name} (${m})`);
  const left = "border-l-2 border-l-[#d4d4e0]";

  // everything in one row of small cells, on the screen and in the print
  const rows: Slot[][] = [slots];

  return (
    <div className="rc-grid">
      {rows.map((row, ri) => (
      <div key={ri} className="overflow-x-auto break-inside-avoid">
      <table className="mb-4 w-full min-w-[1150px] table-fixed border-collapse text-[10px] print:min-w-0 print:text-[8px]">
        <colgroup>
          <col style={{ width: "9%" }} />
          {row.flatMap((sl) => [0, 1, 2].map((k) => <col key={`${sl.key}${k}`} />))}
        </colgroup>
        <thead>
          <tr className="bg-[#fafaff]">
            <th className={`${headCell} text-left`} rowSpan={2}>Subject</th>
            {row.map((sl) => (
              <th key={sl.key} colSpan={3} className={`${headCell} ${left} text-center`}>
                {sl.head}
                <span className="block min-h-[1em] text-[8px] font-normal normal-case tracking-normal">{sl.sub}</span>
              </th>
            ))}
          </tr>
          <tr className="bg-[#fafaff]">
            {row.map((sl) => {
              const u = usualMax(sl.test);
              return (
                <Fragment key={sl.key}>
                  <th className={`${subHead} ${left} text-right`}>{short("W", u.W)}</th>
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
              <td className={`${cell} whitespace-nowrap`}>{base}{optional.has(base) ? " *" : ""}</td>
              {row.map((sl) => {
                const { one, w, o } = partsOf(sl.test, base);
                const u = usualMax(sl.test);
                const parts = [one, w, o].filter((x): x is Paper => Boolean(x));
                if (parts.length === 0)
                  return (
                    <Fragment key={sl.key}>
                      <td className={`${cell} ${left} text-right`}>—</td>
                      <td className={`${cell} text-right`}>—</td>
                      <td className={`${cell} text-right`}>—</td>
                    </Fragment>
                  );
                const tmax = parts.reduce((n, x) => n + x.max, 0);
                const got = parts.filter((x) => x.obtained !== null);
                const tobt = got.reduce((n, x) => n + (x.obtained ?? 0), 0);
                const absentAll = parts.every((x) => x.isAbsent);
                // a written + oral subject passes or fails on the two together
                const joint = Boolean(w && o && sl.test && usesNewMarking(sl.test.date));
                const short_ = joint && got.length === parts.length && parts.every((x) => x.pass !== null)
                  && tobt < parts.reduce((n, x) => n + x.pass!, 0);
                return (
                  <Fragment key={sl.key}>
                    <td className={`${cell} ${left} whitespace-nowrap text-right tabular-nums ${!joint && failed(w) ? "text-[var(--bad)]" : ""}`}>
                      {mark(w, u.W)}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right tabular-nums ${!joint && failed(o) ? "text-[var(--bad)]" : ""}`}>
                      {mark(o, u.O)}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-right font-medium tabular-nums ${short_ || failed(one) ? "text-[var(--bad)]" : ""}`}>
                      {absentAll ? "Ab"
                        : got.length
                          ? <>{tobt}</>
                          : <span className="text-[var(--faint)]">—</span>}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
          <tr className="bg-[#fafaff] font-semibold">
            <td className={cell}>Total</td>
            {row.map((sl) => {
              const t = sl.test;
              const pct = t && t.graded > 0 && t.max > 0 ? percentage(t.obtained, t.max) : null;
              return (
                <Fragment key={sl.key}>
                  <td colSpan={3} className={`${cell} ${left} text-right tabular-nums`}>
                    {t && t.graded > 0
                      ? <>{t.obtained}<span className="font-normal text-[var(--faint)]">/{t.max}</span>
                          {pct !== null && <span className="font-normal text-[var(--muted)]"> · {pct}%</span>}</>
                      : "—"}
                  </td>
                </Fragment>
              );
            })}
          </tr>
          <tr>
            <td className={`${cell} text-[var(--muted)]`}>Grade</td>
            {row.map((sl) => {
              const t = sl.test;
              const pct = t && t.graded > 0 && t.max > 0 ? percentage(t.obtained, t.max) : null;
              return (
                <td key={sl.key} colSpan={3} className={`${cell} ${left} text-right font-medium`}>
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
        W = Written, O = Oral, T = Total. The number in brackets is the maximum marks for that column.
        {optional.size > 0 && " * Optional subject, not counted in the total."}
      </p>
    </div>
  );
}
