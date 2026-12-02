import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listCenters, listClasses, listSessions } from "@/lib/queries";
import { Badge, Card, Empty, PageHeader, StatCard } from "@/components/ui";
import Pager from "@/components/Pager";
import { pageFrom, pageWindow } from "@/lib/paginate";
import { fmtDate } from "@/lib/format";
import {
  BASIS_LABEL, byCentre, OUTCOME_LABEL, promotionRows, readFilter, RECORDED_LABEL, type Outcome,
} from "@/lib/promotion-summary";

export const metadata = { title: "Promotion summary · Pehchaan" };

const PATH = "/manage/promotions/summary";
const TONE: Record<Outcome, string> = { promote: "ok", retain: "warn", graduate: "info", hold: "mute" };

export default async function PromotionSummaryPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole("super_admin");
  const sp = await searchParams;
  const [sessions, centres, classes] = await Promise.all([listSessions(), listCenters(), listClasses()]);
  const current = sessions.find((s) => s.is_current) ?? sessions[0];
  if (!current) return <Empty title="No academic session" hint="Open a session first." />;

  const f = readFilter(sp, current.id);
  const session = sessions.find((s) => s.id === f.sessionId) ?? current;
  const recorded = f.view === "recorded";
  const words = recorded ? RECORDED_LABEL : OUTCOME_LABEL;

  const rows = await promotionRows(f);
  const centreRows = byCentre(rows);
  const sum = (k: "total" | "promote" | "retain" | "graduate" | "hold" | "noMarks") =>
    centreRows.reduce((n, c) => n + c[k], 0);

  const keep = Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "page")) as Record<string, string>;
  const link = (over: Record<string, string>) => {
    const next = new URLSearchParams({ ...keep, ...over });
    for (const [k, v] of [...next]) if (!v) next.delete(k);
    return `${PATH}?${next}`;
  };
  const download = (what: "centres" | "students") =>
    `/api/promotions/export?${new URLSearchParams({ ...keep, what })}`;

  const pg = pageFrom(sp, 50);
  const shown = rows.slice(pg.offset, pg.offset + pg.size);
  const win = pageWindow(pg, shown.length, rows.length);
  const filtered = Boolean(f.centerId || f.classId || f.section || f.outcome || f.basis || f.q || f.from || f.to);

  return (
    <>
      <PageHeader title="Promotion summary"
        subtitle={`Centre by centre · session ${session.name}`}
        back={{ href: "/manage/promotions", label: "Run promotion" }} />

      <div className="mb-3 flex flex-wrap gap-1.5">
        <Link href={link({ view: "" })} className={`btn btn-sm ${!recorded ? "btn-primary" : "btn-ghost"}`}>
          Preview: what would happen
        </Link>
        <Link href={link({ view: "recorded" })} className={`btn btn-sm ${recorded ? "btn-primary" : "btn-ghost"}`}>
          Promoted so far
        </Link>
      </div>

      <form key={JSON.stringify(sp)} action={PATH} className="card card-pad mb-4">
        {recorded && <input type="hidden" name="view" value="recorded" />}
        <div className="flex flex-wrap items-end gap-3">
          <Pick label="Session" name="session" value={String(session.id)}
            options={sessions.map((s) => [String(s.id), s.name + (s.is_current ? " (current)" : "")])} />
          <Pick label="Centre" name="center" value={String(f.centerId ?? "")} all="All centres"
            options={centres.map((c) => [String(c.id), `${c.code} · ${c.name}`])} />
          <Pick label="Class" name="class" value={String(f.classId ?? "")} all="All classes"
            options={classes.map((c) => [String(c.id), c.name])} />
          <Pick label="Section" name="section" value={f.section ?? ""} all="Both"
            options={[["M", "M"], ["E", "E"]]} />
          <Pick label="Outcome" name="outcome" value={f.outcome ?? ""} all="Any outcome"
            options={Object.entries(words).filter(([k]) => !recorded || k !== "hold")} />
          <Pick label="Decided by" name="basis" value={f.basis ?? ""} all="Anything"
            options={Object.entries(BASIS_LABEL)} />
          {recorded && (
            <>
              <DateBox label="From date" name="from" value={f.from ?? ""} />
              <DateBox label="To date" name="to" value={f.to ?? ""} />
            </>
          )}
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Search</span>
            <input className="input w-[200px]" name="q" defaultValue={f.q ?? ""} placeholder="Name or enrolment no." />
          </label>
          <button className="btn btn-primary btn-sm h-[38px]" type="submit">Apply filters</button>
          {filtered && (
            <Link href={recorded ? `${PATH}?view=recorded` : PATH} className="btn btn-ghost btn-sm h-[38px]">Clear</Link>
          )}
        </div>
      </form>

      <p className="mb-4 rounded-[9px] border border-[var(--border)] bg-[#fafaff] px-3.5 py-2.5 text-[13px] text-[var(--muted)]">
        {recorded
          ? "Children actually moved, by the year-end run or one at a time from a student's page."
          : "A preview only: nobody is moved by looking at this. A child moves up if their total reaches the total of the pass marks, "
            + "repeats if it falls short, and moves up if there are no marks. Retain or hold set on a student's page overrides the marks."}
      </p>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Students" value={sum("total")} hint={recorded ? "moves recorded" : "active this session"} />
        <StatCard label={words.promote} value={sum("promote")} />
        <StatCard label={words.retain} value={sum("retain")} />
        <StatCard label={words.graduate} value={sum("graduate")} />
        {recorded
          ? <StatCard label="No marks on record" value={sum("noMarks")} />
          : <StatCard label="On hold" value={sum("hold")} />}
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Centre by centre</h2>
        <a className="btn btn-ghost btn-sm" href={download("centres")} download>↓ Download centre totals</a>
      </div>
      <Card pad={false}>
        {centreRows.length === 0 ? (
          <Empty title={recorded ? "No promotions recorded" : "No students found"}
            hint={recorded ? "Nobody has been promoted for these filters. Choose Preview to see what a run would do."
              : "Try wider filters."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Centre</th><th>Students</th><th>{words.promote}</th><th>{words.retain}</th>
                  <th>{words.graduate}</th>{!recorded && <th>On hold</th>}<th>Of which no marks</th><th>{words.promote} %</th>
                </tr>
              </thead>
              <tbody>
                {centreRows.map((c) => (
                  <tr key={c.centerId}>
                    <td><Link href={link({ center: String(c.centerId) })} className="font-medium hover:underline">{c.center}</Link></td>
                    <td className="tabular-nums">{c.total}</td>
                    <td className="tabular-nums font-semibold text-[var(--ok)]">{c.promote}</td>
                    <td className="tabular-nums text-[var(--warn)]">{c.retain}</td>
                    <td className="tabular-nums">{c.graduate}</td>
                    {!recorded && <td className="tabular-nums">{c.hold}</td>}
                    <td className="tabular-nums text-[var(--muted)]">{c.noMarks}</td>
                    <td className="tabular-nums">{Math.round((c.promote / c.total) * 100)}%</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td>Total</td>
                  <td className="tabular-nums">{sum("total")}</td>
                  <td className="tabular-nums">{sum("promote")}</td>
                  <td className="tabular-nums">{sum("retain")}</td>
                  <td className="tabular-nums">{sum("graduate")}</td>
                  {!recorded && <td className="tabular-nums">{sum("hold")}</td>}
                  <td className="tabular-nums">{sum("noMarks")}</td>
                  <td className="tabular-nums">{Math.round((sum("promote") / sum("total")) * 100)}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {rows.length > 0 && (
        <>
          <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Students</h2>
            <a className="btn btn-ghost btn-sm" href={download("students")} download>↓ Download student list</a>
          </div>
          <Card pad={false}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Student</th><th>Centre</th><th>Class</th><th>Next class</th><th>Outcome</th><th>Decided by</th>
                    <th>{recorded ? "Date" : "Marks / needed"}</th>{recorded && <th>By</th>}<th></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r, i) => (
                    <tr key={`${r.studentId}-${i}`}>
                      <td>
                        <Link href={`/students/${r.studentId}`} className="font-medium hover:underline">{r.student}</Link>
                        <div className="font-mono text-[11px] text-[var(--faint)]">{r.enrollmentNo}</div>
                      </td>
                      <td className="text-[var(--muted)]">{r.center}</td>
                      <td className="whitespace-nowrap text-[var(--muted)]">{r.fromClass}{r.section ? ` · ${r.section}` : ""}</td>
                      <td className="text-[var(--muted)]">{r.toClass ?? "—"}</td>
                      <td><Badge tone={TONE[r.outcome]} dot={false}>{words[r.outcome]}</Badge></td>
                      <td className="text-[13px] text-[var(--muted)]">
                        {BASIS_LABEL[r.basis]}{r.reason && <div className="text-[12px]">{r.reason}</div>}
                      </td>
                      <td className="whitespace-nowrap tabular-nums">
                        {recorded ? (r.movedOn ? fmtDate(r.movedOn) : "—")
                          : r.obtained === null ? "—" : `${r.obtained} / ${r.passMark}`}
                      </td>
                      {recorded && <td className="text-[var(--muted)]">{r.movedBy ?? "—"}</td>}
                      <td className="text-right">
                        <Link href={`/students/${r.studentId}/report-card?session=${session.id}`} className="btn btn-ghost btn-sm">
                          Marksheet
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={pg.page} pages={win.pages} first={win.first} last={win.last} total={rows.length} unit="student" />
          </Card>
        </>
      )}
    </>
  );
}

function Pick({ label, name, value, options, all }:
  { label: string; name: string; value: string; options: string[][]; all?: string }) {
  return (
    <label className="text-[13px] text-[var(--muted)]">
      <span className="mb-1 block font-medium">{label}</span>
      <select className="select w-auto" name={name} defaultValue={value}>
        {all && <option value="">{all}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function DateBox({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <label className="text-[13px] text-[var(--muted)]">
      <span className="mb-1 block font-medium">{label}</span>
      <input className="input w-auto" type="date" name={name} defaultValue={value} />
    </label>
  );
}
