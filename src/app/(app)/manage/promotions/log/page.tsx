import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listCenters, listClasses, listSessions } from "@/lib/queries";
import { Badge, Card, Empty, PageHeader, StatCard } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { promotionLog, type LogRow } from "@/lib/promotion-log";

export const metadata = { title: "Promotion log · Pehchaan" };
const PATH = "/manage/promotions/log";

const WHAT: Record<LogRow["what"], [string, "ok" | "warn" | "bad" | "mute"]> = {
  promoted: ["Promoted", "ok"], retained: ["Kept in class", "warn"], graduated: ["Passed out", "ok"],
  hold: ["On hold", "mute"], to_promote: ["To be promoted", "ok"], to_retain: ["To stay in class", "warn"],
};
const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null);

/**
 * One list of everything done about promotion: children already moved, and the
 * decisions teachers and the office have recorded that wait for the year-end run.
 */
export default async function PromotionLogPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole("super_admin", "admin");
  const sp = await searchParams;
  const [sessions, centres, classes] = await Promise.all([listSessions(), listCenters(), listClasses()]);
  const rows = await promotionLog({
    sessionId: num(sp.session), centerId: num(sp.center), classId: num(sp.class),
    status: sp.status ?? "", by: sp.by ?? "", q: sp.q ?? "",
  });
  const shown = rows.slice(0, 500);
  const moved = rows.filter((r) => r.status === "moved").length;
  const decided = rows.length - moved;
  const filtered = Object.entries(sp).some(([k, v]) => v && k !== "page");

  return (
    <>
      <PageHeader title="Promotion log"
        subtitle="Who was promoted, kept back or put on hold, when, and by whom — across every session"
        back={{ href: "/manage/promotions/summary", label: "Promotion summary" }} />

      <form action={PATH} className="card card-pad mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Pick label="Session" name="session" value={sp.session ?? ""} all="All sessions"
            options={sessions.map((s) => [String(s.id), s.name + (s.is_current ? " (current)" : "")])} />
          <Pick label="Centre" name="center" value={sp.center ?? ""} all="All centres"
            options={centres.map((c) => [String(c.id), `${c.code} · ${c.name}`])} />
          <Pick label="Class" name="class" value={sp.class ?? ""} all="All classes"
            options={classes.map((c) => [String(c.id), c.name])} />
          <Pick label="Status" name="status" value={sp.status ?? ""} all="Moved and decided"
            options={[["moved", "Already moved"], ["decided", "Decision recorded, not yet moved"]]} />
          <Pick label="Done by" name="by" value={sp.by ?? ""} all="Anyone"
            options={[["teacher", "Teachers and managers"], ["office", "Admin and super admin"]]} />
          <label className="text-[13px] text-[var(--muted)]">
            <span className="mb-1 block font-medium">Search</span>
            <input className="input w-[200px]" name="q" defaultValue={sp.q ?? ""} placeholder="Name or enrolment no." />
          </label>
          <button className="btn btn-primary btn-sm h-[38px]" type="submit">Apply filters</button>
          {filtered && <Link href={PATH} className="btn btn-ghost btn-sm h-[38px]">Clear</Link>}
        </div>
      </form>

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Entries" value={rows.length} hint="for these filters" />
        <StatCard label="Already moved" value={moved} hint="by the year-end run or by hand" tone="ok" />
        <StatCard label="Decided, waiting for the run" value={decided} hint="recorded by teachers or the office" />
      </div>

      <Card pad={false}>
        {shown.length === 0 ? (
          <Empty title="Nothing recorded yet"
            hint={filtered ? "Try wider filters." : "Decisions teachers record on Promote my class, and moves made by the year-end run, will appear here."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl w-full text-[13px]">
              <thead>
                <tr>
                  <th>Date</th><th>Session</th><th>Student</th><th>Centre</th><th>From</th><th>To</th>
                  <th>What</th><th>Done by</th><th>Remark</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const [word, tone] = WHAT[r.what];
                  return (
                    <tr key={r.key}>
                      <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                      <td className="whitespace-nowrap">{r.session}</td>
                      <td>
                        <Link href={`/students/${r.studentId}`} className="font-medium hover:text-[var(--brand)]">{r.student}</Link>
                        <div className="text-[12px] text-[var(--muted)]">{r.enrollmentNo}</div>
                      </td>
                      <td>{r.center}</td>
                      <td className="whitespace-nowrap">{r.fromClass}</td>
                      <td className="whitespace-nowrap">{r.toClass ?? "—"}</td>
                      <td>
                        <Badge tone={tone}>{word}</Badge>
                        <div className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                          {r.status === "moved" ? "moved" : "waiting for the year-end run"}
                        </div>
                      </td>
                      <td>
                        {r.by ?? "—"}
                        {r.byRole && <div className="text-[12px] text-[var(--muted)]">{r.byRole}</div>}
                        {r.decidedOn && <div className="text-[11.5px] text-[var(--muted)]">decided by {r.decidedOn}</div>}
                      </td>
                      <td className="max-w-[300px] text-[12.5px] text-[var(--muted)]">{r.remark ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {rows.length > shown.length && (
        <p className="mt-2 text-[12.5px] text-[var(--muted)]">
          Showing the newest {shown.length} of {rows.length}. Narrow the filters to see the rest.
        </p>
      )}
    </>
  );
}

function Pick({ label, name, value, all, options }: {
  label: string; name: string; value: string; all: string; options: string[][];
}) {
  return (
    <label className="text-[13px] text-[var(--muted)]">
      <span className="mb-1 block font-medium">{label}</span>
      <select className="input" name={name} defaultValue={value}>
        <option value="">{all}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
