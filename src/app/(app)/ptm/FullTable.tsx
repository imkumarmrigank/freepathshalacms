import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import Pager from "@/components/Pager";
import { IconDownload } from "@/components/icons";
import { query } from "@/lib/db";
import { centersForUser, listClasses, resolveCenterId } from "@/lib/queries";
import { runReport, type ReportParams } from "@/lib/reports";
import { fmtDate, titleCase } from "@/lib/format";
import { pageFrom, pageWindow } from "@/lib/paginate";
import { engagementLabel, modeLabel, parentLabel, priorityLabel } from "@/lib/ptm-meta";
import type { SessionUser } from "@/lib/auth";

const TONE: Record<string, string> = { attentive: "ok", neutral: "warn", resistant: "bad" };

/**
 * Everything a mentor filled in for each parent meeting, for administrators.
 * The rows are the "PTM and follow-ups" report's own, so the screen and the
 * download cannot disagree.
 */
export default async function FullTable({
  user, sp,
}: { user: SessionUser; sp: Record<string, string | undefined> }) {
  const [centers, classes, sessions, mentors] = await Promise.all([
    centersForUser(user), listClasses(),
    query<{ id: number; name: string }>("SELECT id, name FROM academic_sessions ORDER BY start_date DESC"),
    query<{ id: number; name: string }>(
      `SELECT u.id, u.name FROM users u
        WHERE EXISTS (SELECT 1 FROM ptm_interactions i WHERE i.mentor_id = u.id) ORDER BY u.name`),
  ]);
  const isDate = (d?: string) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "");
  const params: ReportParams = {
    from: isDate(sp.from) ? sp.from! : "2000-01-01",
    to: isDate(sp.to) ? sp.to! : "2999-12-31",
    centerId: resolveCenterId(user, sp.center),
    classId: Number(sp.class) || null,
    sessionId: Number(sp.session) || 0,
    role: null,
    mentorId: Number(sp.mentor) || null,
    engagement: sp.engagement || null,
    q: sp.q?.trim() || null,
  };
  const { columns, rows } = await runReport("ptm-summary", params, user);

  const pg = pageFrom(sp);
  const total = rows.length;
  const shown = rows.slice(pg.offset, pg.offset + pg.size);
  const win = pageWindow(pg, shown.length, total);

  const exportQs = new URLSearchParams({
    report: "ptm-summary", from: params.from, to: params.to,
    session: params.sessionId ? String(params.sessionId) : "all",
    ...(params.centerId ? { center: String(params.centerId) } : {}),
    ...(params.classId ? { class: String(params.classId) } : {}),
    ...(params.mentorId ? { mentor: String(params.mentorId) } : {}),
    ...(params.engagement ? { engagement: params.engagement } : {}),
    ...(params.q ? { q: params.q } : {}),
  });

  // the student leads and stays put while the rest scrolls sideways
  const cols = [
    ...columns.filter((c) => c.key === "student"),
    ...columns.filter((c) => c.key !== "student" && c.key !== "enrollment_no"),
  ];
  const show = (key: string, v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    if (!s || s === "—") return <span className="text-[var(--faint)]">—</span>;
    switch (key) {
      case "interaction_date": case "written_on": case "follow_up_date": return fmtDate(s);
      case "parent_present": return parentLabel(s);
      case "engagement": return <Badge tone={TONE[s]}>{engagementLabel(s)}</Badge>;
      case "mode": return modeLabel(s);
      case "follow_up": return titleCase(s);
      case "follow_up_priority": return priorityLabel(s);
      default: return s;
    }
  };

  return (
    <>
      <PageHeader title="PTM interactions"
        subtitle={`${total} interaction${total === 1 ? "" : "s"} · everything the mentor filled in`}
        right={
          <>
            {total > 0 && (
              <Link href={`/api/reports/export?${exportQs}`} className="btn btn-primary" prefetch={false}>
                <IconDownload className="h-4 w-4" /> Download Excel
              </Link>
            )}
            <Link href="/ptm/meetings" className="btn btn-ghost">Scheduled PTMs</Link>
          </>
        } />

      <Filters
        centers={centers} classes={classes} current={sp} dates
        searchPlaceholder="Search student or mentor"
        extra={[
          { name: "mentor", label: "All mentors", options: mentors.map((m) => ({ value: m.id, label: m.name })) },
          { name: "session", label: "All sessions", options: sessions.map((s) => ({ value: s.id, label: s.name })) },
          { name: "engagement", label: "All engagement",
            options: ["attentive", "neutral", "resistant"].map((v) => ({ value: v, label: engagementLabel(v) })) },
        ]}
      />

      <Card className="mt-4 overflow-hidden" pad={false}>
        {total === 0 ? (
          <Empty title="No interactions found" hint="Try a wider date range or fewer filters." />
        ) : (
          <div className="max-h-[70vh] overflow-auto">
            <table className="tbl">
              <thead>
                <tr>
                  {cols.map((c, i) => (
                    <th key={c.key} className={`sticky top-0 whitespace-nowrap bg-[#fafaff] ${i === 0 ? "left-0 z-20" : "z-10"}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={String(r.id)} className="align-top">
                    {cols.map((c, i) => i === 0 ? (
                      <td key={c.key} className="sticky left-0 z-[5] min-w-[180px] bg-white">
                        <Link href={`/ptm/${r.id}`} className="font-medium hover:text-[var(--brand)]">
                          {String(r.student)}
                        </Link>
                        <div className="font-mono text-[11px] text-[var(--faint)]">{String(r.enrollment_no)}</div>
                      </td>
                    ) : (
                      <td key={c.key} className={c.long || c.key.endsWith("_tags")
                        ? "min-w-[260px] whitespace-pre-wrap" : "whitespace-nowrap"}>
                        {show(c.key, r[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={pg.page} pages={win.pages} first={win.first} last={win.last}
          total={total} unit="interaction" />
      </Card>
    </>
  );
}
