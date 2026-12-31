import Link from "next/link";
import { requireFeature } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, listClasses, resolveCenterId } from "@/lib/queries";
import { Avatar, Badge, Card, Empty, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import FlagMark from "@/components/FlagMark";
import SiblingMark from "@/components/SiblingMark";
import TransportMark from "@/components/TransportMark";
import { SIBLING_STUB, SIBLING_JOIN, fillSiblings } from "@/lib/siblings";
import { fmtDate, fullName, titleCase } from "@/lib/format";
import { isGlobalRole } from "@/lib/roles";
import Pager from "@/components/Pager";
import { pageFrom, pageWindow, totalOf } from "@/lib/paginate";
import { getT } from "@/lib/i18n";
import { engagementLabel, parentLabel } from "@/lib/ptm-meta";
import RecoveredMark from "@/components/Recovered";
import FullTable from "./FullTable";

const TONE: Record<string, string> = { attentive: "ok", neutral: "warn", resistant: "bad" };

export default async function PtmPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("ptm");
  const t = await getT();
  const sp = await searchParams;
  // administrators read every filled item; everyone else keeps the short list
  if (user.role === "super_admin" || user.role === "admin")
    return <FullTable user={user} sp={sp} />;
  // A parent conversation is history: it stays listed when a new session
  // starts. The session is only a filter, for reading one year on its own.
  const [centers, classes, sessions] = await Promise.all([
    centersForUser(user), listClasses(),
    query<{ id: number; name: string }>(
      "SELECT id, name FROM academic_sessions ORDER BY start_date DESC"),
  ]);
  const centerId = resolveCenterId(user, sp.center);

  const params: unknown[] = [];
  let where = "";
  if (Number(sp.session)) { params.push(Number(sp.session)); where += ` AND i.session_id = $${params.length}`; }
  if (centerId) { params.push(centerId); where += ` AND i.center_id = $${params.length}`; }
  if (sp.class) { params.push(Number(sp.class)); where += ` AND i.class_level_id = $${params.length}`; }
  if (sp.engagement) { params.push(sp.engagement); where += ` AND i.engagement = $${params.length}`; }
  if (sp.q) {
    params.push(`%${sp.q.trim()}%`);
    where += ` AND (s.first_name ILIKE $${params.length} OR s.last_name ILIKE $${params.length}
                    OR s.enrollment_no ILIKE $${params.length} OR u.name ILIKE $${params.length})`;
  }

  const pg = pageFrom(sp);
  params.push(pg.size, pg.offset);

  const rows = await query<{
    id: number; interaction_date: string; first_name: string; last_name: string | null;
    enrollment_no: string; mentor: string | null; parent_present: string; engagement: string;
    center_name: string; class_name: string | null;
    follow_up_required: boolean; follow_up_status: string;
    flag_status: string | null; flag_urgency: string | null; flag_on: string | null;
    sibling_count: number; sibling_names: string | null; transport_mode: string | null;
    total_rows: string;
  }>(
    `SELECT count(*) OVER () AS total_rows,
            i.id, i.interaction_date, s.first_name, s.last_name, s.enrollment_no, s.transport_mode,
            u.name AS mentor, i.parent_present, i.engagement, ce.name AS center_name,
            cl.name AS class_name, i.follow_up_required, i.follow_up_status,
            cf.status AS flag_status, cf.urgency AS flag_urgency,
            cf.raised_on AS flag_on, ${SIBLING_STUB}
       FROM ptm_interactions i
       JOIN students s ON s.id = i.student_id
       JOIN centers ce ON ce.id = i.center_id
       LEFT JOIN users u ON u.id = i.mentor_id
       LEFT JOIN class_levels cl ON cl.id = i.class_level_id
       LEFT JOIN counselling_flags cf ON cf.student_id = s.id AND cf.status <> 'closed'
       ${SIBLING_JOIN}
      WHERE 1 = 1 ${where}
      ORDER BY i.interaction_date DESC, i.id DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  await fillSiblings(rows);
  const total = totalOf(rows);
  const win = pageWindow(pg, rows.length, total);

  return (
    <>
      <PageHeader title={t("PTM interactions")}
        subtitle={`${total} interaction${total === 1 ? "" : "s"}${
          sessions.find((s) => s.id === Number(sp.session))?.name.replace(/^/, " in ") ?? ""}`}
        right={
          <>
            <Link href="/ptm/meetings" className="btn btn-ghost">Scheduled PTMs</Link>
          </>
        } />

      <Filters
        centers={isGlobalRole(user.role) ? centers : []}
        classes={classes}
        current={sp}
        searchPlaceholder={t("Search student or mentor")}
        extra={[{ name: "session", label: t("All sessions"),
          options: sessions.map((s) => ({ value: s.id, label: s.name })) },
        { name: "engagement", label: t("All engagement"),
          options: ["attentive", "neutral", "resistant"]
            .map((v) => ({ value: v, label: t(engagementLabel(v)) })) }]}
      />

      <Card className="mt-4 overflow-hidden" pad={false}>
        {rows.length === 0 ? (
          <Empty title={t("No interactions recorded")}
            hint={t("Open a scheduled PTM and use Record PTM interaction to log a parent conversation.")}
            action={<Link href="/ptm/meetings" className="btn btn-primary btn-sm">{t("Scheduled PTMs")}</Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("Date")}</th><th>{t("Student")}</th><th>{t("Class")}</th><th>{t("Mentor")}</th>
                  <th>{t("Parent")}</th><th>{t("Engagement")}</th><th>{t("Follow-up")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap font-medium">
                      <Link href={`/ptm/${r.id}`} className="hover:text-[var(--brand)]">
                        {fmtDate(r.interaction_date)}
                      </Link>
                    </td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={fullName(r)} size={30} />
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {fullName(r)}
                            <FlagMark status={r.flag_status} urgency={r.flag_urgency} raisedOn={r.flag_on} />
                            <RecoveredMark no={r.enrollment_no} />
                            <SiblingMark count={r.sibling_count} names={r.sibling_names} />
                            <TransportMark mode={r.transport_mode} />
                          </div>
                          <div className="font-mono text-[11px] text-[var(--faint)]">{r.enrollment_no}</div>
                        </div>
                      </div>
                    </td>
                    <td className="text-[var(--muted)]">
                      {r.class_name ? t(r.class_name) : "—"}
                    </td>
                    <td className="text-[var(--muted)]">{r.mentor ?? "—"}</td>
                    <td className="text-[var(--muted)]">{t(parentLabel(r.parent_present))}</td>
                    <td><Badge tone={TONE[r.engagement]}>{t(engagementLabel(r.engagement))}</Badge></td>
                    <td>
                      {!r.follow_up_required
                        ? <span className="text-[var(--faint)]">—</span>
                        : r.follow_up_status === "pending"
                          ? <Badge tone="warn">{t("Pending")}</Badge>
                          : <Badge tone="ok">{t(titleCase(r.follow_up_status))}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={pg.page} pages={win.pages} first={win.first} last={win.last}
          total={total} unit={t("interaction")} />
      </Card>
    </>
  );
}
