import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { query } from "@/lib/db";
import { listClasses } from "@/lib/queries";
import { Card, Empty, PageHeader, StatCard } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { listRecovered, wasLabel, WAS_OPTIONS } from "@/lib/recovered-list";
import { monthRange, periodRange } from "@/lib/periods";

export const metadata = { title: "Recovered students · Pehchaan" };

const PATH = "/manage/recovered";
const PERIODS = [
  { key: "today", label: "Today" },
  { key: "this-week", label: "This week" },
  { key: "last-week", label: "Last week" },
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Search = {
  center?: string; class?: string; was?: string; q?: string;
  period?: string; month?: string; from?: string; to?: string;
};

export default async function RecoveredPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole("super_admin", "admin");
  const sp = await searchParams;
  const centerId = Number(sp.center) || null;
  const classId = Number(sp.class) || null;
  const was = WAS_OPTIONS.some((o) => o.value === sp.was) ? sp.was! : null;
  const q = (sp.q ?? "").trim();

  // one date choice at a time: a shortcut, else a month, else a from/to range
  const period = PERIODS.some((p) => p.key === sp.period) ? sp.period! : null;
  const month = !period && /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : null;
  const typed = {
    from: DAY.test(sp.from ?? "") ? sp.from! : null,
    to: DAY.test(sp.to ?? "") ? sp.to! : null,
  };
  const { from, to } = period ? periodRange(period) : month ? monthRange(month) : typed;

  const [rows, everyone, centres, classes] = await Promise.all([
    listRecovered({ from, to, centerId, classId, was, q }),
    listRecovered(),
    query<{ id: number; code: string; name: string }>(
      "SELECT id, code, name FROM centers WHERE is_active ORDER BY code"),
    listClasses(),
  ]);

  const keep: Record<string, string> = {
    ...(centerId ? { center: String(centerId) } : {}),
    ...(classId ? { class: String(classId) } : {}),
    ...(was ? { was } : {}),
    ...(q ? { q } : {}),
  };
  const periodLink = (key: string) =>
    `${PATH}?${new URLSearchParams({ ...keep, ...(key ? { period: key } : {}) })}`;
  const download = (format: "xlsx" | "csv") =>
    `/api/reports/export?${new URLSearchParams({
      report: "recovered-students", from: from ?? "2000-01-01", to: to ?? "2999-12-31",
      ...(centerId ? { center: String(centerId) } : {}),
      ...(classId ? { class: String(classId) } : {}),
      ...(was ? { wasStatus: was } : {}),
      ...(q ? { q } : {}),
      ...(format === "csv" ? { format: "csv" } : {}),
    })}`;
  const filtered = Boolean(centerId || classId || was || q || from || to);
  const shownRange = from || to
    ? `${from ? fmtDate(from) : "the start"} to ${to ? fmtDate(to) : "today"}` : "all dates";

  return (
    <>
      <PageHeader title="Recovered students"
        subtitle="Children who were inactive, suspended, dropped or passed out and are back on the roll" />

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <StatCard label="Recovered" value={everyone.length} hint="on the roll again" />
        <StatCard label="Showing" value={rows.length} hint={shownRange} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {[{ key: "", label: "All dates" }, ...PERIODS].map((p) => (
          <Link key={p.key} href={periodLink(p.key)}
            className={`btn btn-sm ${(p.key === (period ?? "") && !month && !typed.from && !typed.to)
              ? "btn-primary" : "btn-ghost"}`}>
            {p.label}
          </Link>
        ))}
      </div>

      <form key={JSON.stringify(sp)} action={PATH} className="card card-pad mb-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Centre</span>
            <select className="select w-auto" name="center" defaultValue={centerId ?? ""}>
              <option value="">All centres</option>
              {centres.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </select>
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Class</span>
            <select className="select w-auto" name="class" defaultValue={classId ?? ""}>
              <option value="">All classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Was</span>
            <select className="select w-auto" name="was" defaultValue={was ?? ""}>
              <option value="">Any status</option>
              {WAS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Month</span>
            <input className="input w-auto" type="month" name="month" defaultValue={month ?? ""} />
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">From date</span>
            <input className="input w-auto" type="date" name="from" defaultValue={typed.from ?? ""} />
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">To date</span>
            <input className="input w-auto" type="date" name="to" defaultValue={typed.to ?? ""} />
          </label>
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Search</span>
            <input className="input w-[220px]" name="q" defaultValue={q}
              placeholder="Name, enrolment, father, phone" />
          </label>
          <button className="btn btn-primary btn-sm h-[38px]" type="submit">Apply filters</button>
          {filtered && <Link href={PATH} className="btn btn-ghost btn-sm h-[38px]">Clear</Link>}
        </div>
        <p className="mt-2 text-[12px] text-[var(--faint)]">
          For one day, put the same date in From and To. A month, if chosen, is used instead of those dates.
        </p>
      </form>

      <div className="mb-3 flex flex-wrap justify-end gap-2">
        <a className="btn btn-ghost btn-sm" href={download("xlsx")} download>↓ Download Excel</a>
        <a className="btn btn-ghost btn-sm" href={download("csv")} download>↓ Download CSV</a>
      </div>

      <Card pad={false}>
        {rows.length === 0 ? (
          <Empty title="No recovered students found"
            hint={filtered ? "Try a wider date range or clear the filters." : "Nobody has come back yet."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Student</th><th>Centre</th><th>Class</th><th>Recovered on</th>
                  <th>Was</th><th>Why they had left</th><th>Brought back by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/students/${r.id}`} className="font-medium hover:underline">{r.student}</Link>
                      <div className="font-mono text-[11px] text-[var(--faint)]">{r.enrollment_no}</div>
                      {r.father_name && <div className="text-[12px] text-[var(--muted)]">Father: {r.father_name}</div>}
                    </td>
                    <td className="text-[var(--muted)]">{r.center_name}</td>
                    <td className="text-[var(--muted)]">{r.class_name ?? "—"}</td>
                    <td className="whitespace-nowrap">{r.recovered_on ? fmtDate(r.recovered_on) : "—"}</td>
                    <td className="text-[var(--muted)]">{wasLabel(r.was)}</td>
                    <td className="max-w-[240px] text-[13px]">
                      {r.left_reason ?? "—"}
                      {r.note && <div className="text-[12px] text-[var(--muted)]">{r.note}</div>}
                    </td>
                    <td className="text-[var(--muted)]">{r.by_name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
