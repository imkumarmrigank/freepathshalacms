import Link from "next/link";
import { requireFeature } from "@/lib/auth";
import { query, one } from "@/lib/db";
import { centersForUser, currentSession, listClasses, listSessions, resolveCenterId } from "@/lib/queries";
import { Avatar, Badge, Card, Empty, Meter, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import { fmtDate, fullName } from "@/lib/format";
import { isGlobalRole, canAdmitStudents, canChangeSection } from "@/lib/roles";
import { SECTIONS, isSection } from "@/lib/sections";
import SectionPicker from "./SectionPicker";
import Pager from "@/components/Pager";
import SortHeader, { sortFrom } from "@/components/SortHeader";
import FlagMark from "@/components/FlagMark";
import SiblingMark from "@/components/SiblingMark";
import TransportMark from "@/components/TransportMark";
import { SIBLING_STUB, SIBLING_JOIN, fillSiblings } from "@/lib/siblings";
import { pageFrom, pageWindow, totalOf } from "@/lib/paginate";
import { getT } from "@/lib/i18n";
import RecoveredMark from "@/components/Recovered";

const STATUS_TONE: Record<string, string> = {
  active: "ok", inactive: "mute", graduated: "info", transferred: "mute", dropped: "bad", suspended: "warn",
};

type Row = {
  id: number; enrollment_no: string; first_name: string; last_name: string | null;
  status: string; class_name: string | null; center_name: string; section: string | null;
  enrollment_id: number | null;
  admission_date: string; attendance_pct: string | null; enrolled_here: boolean;
  status_changed_on: string | null;
  flag_status: string | null; flag_urgency: string | null; flag_on: string | null;
  sibling_count: number; sibling_names: string | null;
  transport_mode: string | null;
  photo_media_id: number | null;
  total_rows: string;
};

/** What each sortable heading orders by. Aliases from the SELECT are allowed here. */
const ORDER = {
  name: ["lower(s.first_name)", "lower(COALESCE(s.last_name, ''))"],
  enrolment: ["s.enrollment_no"],
  class: ["cl.sequence"],
  centre: ["lower(ce.name)"],
  attendance: ["attendance_pct"],
  admitted: ["s.admission_date"],
  status: ["s.status"],
  changed: ["status_changed_on"],
} as const;
const SORT_COLUMNS = Object.keys(ORDER) as (keyof typeof ORDER)[];

export default async function StudentsPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("students");
  const sp = await searchParams;
  const [centers, classes, sessions, cur] = await Promise.all([
    centersForUser(user), listClasses(), listSessions(), currentSession(),
  ]);

  const sessionId = Number(sp.session) || cur?.id;
  const centerId = resolveCenterId(user, sp.center);
  const classId = Number(sp.class) || null;
  const q = (sp.q ?? "").trim();

  const params: unknown[] = [sessionId ?? 0];
  let where = "";
  if (centerId) { params.push(centerId); where += ` AND s.center_id = $${params.length}`; }
  if (classId) { params.push(classId); where += ` AND e.class_level_id = $${params.length}`; }
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (s.first_name ILIKE $${params.length} OR s.last_name ILIKE $${params.length}
                    OR s.enrollment_no ILIKE $${params.length} OR s.primary_phone ILIKE $${params.length})`;
  }
  if (sp.status) { params.push(sp.status); where += ` AND s.status = $${params.length}`; }
  if (isSection(sp.section)) { params.push(sp.section); where += ` AND e.section = $${params.length}`; }

  // Sorting happens in the query, not the browser: the list is paged, and
  // sorting only the sixty rows on screen would put the wrong child first.
  const { sort, dir } = sortFrom(sp, SORT_COLUMNS);
  const d = dir === "desc" ? "DESC" : "ASC";
  const orderBy = sort
    ? `${ORDER[sort].map((e) => `${e} ${d} NULLS LAST`).join(", ")}, s.first_name, s.id`
    : "cl.sequence NULLS LAST, s.first_name, s.id";

  const pg = pageFrom(sp);
  params.push(pg.size, pg.offset);

  const rows = await query<Row>(
    `SELECT count(*) OVER () AS total_rows,
            s.id, s.enrollment_no, s.first_name, s.last_name, s.status, s.admission_date, s.transport_mode,
            s.photo_media_id,
            cl.name AS class_name, ce.name AS center_name, e.section, e.id AS enrollment_id,
            cf.status AS flag_status, cf.urgency AS flag_urgency, cf.raised_on AS flag_on,
            ${SIBLING_STUB},
            (e.id IS NOT NULL) AS enrolled_here,
            -- The best date there is for the current status: the dropout date for a
            -- dropout, the day a suspended or passed-out child left, otherwise the
            -- moment the status was last changed. Blank for a child whose status
            -- has not changed since admission.
            to_char(COALESCE(
              CASE WHEN s.status = 'dropped' THEN s.dropout_date END,
              CASE WHEN s.status IN ('suspended','graduated') THEN s.left_on END,
              (s.status_changed_at AT TIME ZONE 'Asia/Kolkata')::date
            ), 'YYYY-MM-DD') AS status_changed_on,
            (SELECT round(100.0 * count(*) FILTER (WHERE a.status IN ('present','late','half_day'))
                    / NULLIF(count(*), 0), 0)
               FROM student_attendance a
              WHERE a.student_id = s.id AND a.session_id = $1) AS attendance_pct
       FROM students s
       JOIN centers ce ON ce.id = s.center_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.session_id = $1
       LEFT JOIN class_levels cl ON cl.id = e.class_level_id
       -- at most one open referral per child, so this cannot multiply the rows
       LEFT JOIN counselling_flags cf ON cf.student_id = s.id AND cf.status <> 'closed'
       ${SIBLING_JOIN}
      WHERE 1=1 ${where}
      ORDER BY ${orderBy}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  await fillSiblings(rows);

  // children already promoted into the next session: shown at once, without waiting for the new session to start
  const upcoming = cur && sessionId === cur.id ? await one<{ id: number; name: string; n: number }>(
    `SELECT ns.id, ns.name, count(e.id) AS n
       FROM academic_sessions ns
       JOIN enrollments e ON e.session_id = ns.id AND e.source = 'promoted' AND e.status = 'active'
       JOIN students s ON s.id = e.student_id
      WHERE ns.sequence = (SELECT sequence + 1 FROM academic_sessions WHERE id = $1)
        ${centerId ? "AND s.center_id = $2" : ""}${classId ? ` AND e.class_level_id = $${centerId ? 3 : 2}` : ""}
      GROUP BY ns.id, ns.name`,
    [cur.id, ...(centerId ? [centerId] : []), ...(classId ? [classId] : [])]) : null;

  const total = totalOf(rows);
  const office = canChangeSection(user.role);
  const t = await getT();
  const sortProps = { sort, dir, sp, basePath: "/students" };
  const win = pageWindow(pg, rows.length, total);

  return (
    <>
      <PageHeader
        title={t("Students")}
        subtitle={(total === 1 ? t("{n} student", { n: total }) : t("{n} students", { n: total }))
          + (cur && sessionId === cur.id ? ` ${t("in {s}", { s: cur.name })}` : "")}
        right={canAdmitStudents(user.role)
          ? <Link href="/students/new" className="btn btn-primary">
              {t("+ Add student")}
            </Link>
          : undefined}
      />

      <Filters
        centers={isGlobalRole(user.role) ? centers : []}
        classes={classes}
        sessions={sessions}
        current={{ ...sp, session: String(sessionId ?? "") }}
        searchPlaceholder={t("Search by name, enrolment no. or phone")}
        extra={[{ name: "section", label: t("All sections"),
          options: SECTIONS.map((x) => ({
            value: x.value, label: t("Section {s}", { s: x.label }) })) },
          { name: "status", label: t("All statuses"),
          options: ["active", "inactive", "suspended", "graduated", "transferred", "dropped"]
            .map((v) => ({ value: v, label: t(v[0].toUpperCase() + v.slice(1)) })) }]}
      />

      {upcoming && Number(upcoming.n) > 0 && (
        <Link href={`/students?${new URLSearchParams({
          ...(Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && ["center", "class"].includes(k))) as Record<string, string>),
          session: String(upcoming.id) })}`}
          className="mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-[#abefc6] bg-[#ecfdf3] px-4 py-3 text-[13.5px] text-[#067647] hover:bg-[#dcfae6]">
          <span>
            <strong>{Number(upcoming.n)}</strong> {Number(upcoming.n) === 1 ? "child has" : "children have"} already been
            promoted into {upcoming.name}. See them in their new class.
          </span>
          <span className="font-medium">View →</span>
        </Link>
      )}

      <Card className="mt-4 overflow-hidden" pad={false}>
        {rows.length === 0 ? (
          <Empty title={t("No students found")}
            hint={canAdmitStudents(user.role)
              ? t("Try a different filter, or add the first student for this centre.")
              : t("Try a different filter. The centre manager admits new students.")}
            action={canAdmitStudents(user.role)
              ? <Link href="/students/new" className="btn btn-primary btn-sm">
                  {t("Add student")}
                </Link>
              : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <SortHeader label={t("Student")} col="name" {...sortProps} />
                  <SortHeader label={t("Enrolment no.")} col="enrolment" {...sortProps} />
                  <SortHeader label={t("Class")} col="class" {...sortProps} />
                  {!centerId && <SortHeader label={t("Centre")} col="centre" {...sortProps} />}
                  <SortHeader label={t("Attendance")} col="attendance" {...sortProps} />
                  <SortHeader label={t("Admitted")} col="admitted" {...sortProps} />
                  <SortHeader label={t("Status")} col="status" {...sortProps} />
                  <SortHeader label={t("Status changed")} col="changed" {...sortProps} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/students/${r.id}`} className="flex items-center gap-2.5 hover:text-[var(--brand)]">
                        <Avatar name={fullName(r)} size={32}
                          src={r.photo_media_id ? `/api/media/${r.photo_media_id}` : null} />
                        <span className="font-medium">
                          {fullName(r)}
                          <FlagMark status={r.flag_status} urgency={r.flag_urgency} raisedOn={r.flag_on} />
                          <RecoveredMark id={r.id} />
                          <SiblingMark count={r.sibling_count} names={r.sibling_names} />
                          <TransportMark mode={r.transport_mode} />
                        </span>
                      </Link>
                    </td>
                    <td className="font-mono text-[13px] text-[var(--muted)]">{r.enrollment_no}</td>
                    <td>
                      {r.class_name
                        ? (office && r.enrollment_id
                            ? <span className="inline-flex items-center gap-2">
                                {t(r.class_name)}
                                <SectionPicker enrollmentId={r.enrollment_id} section={r.section} compact />
                              </span>
                            : <>{t(r.class_name)}{r.section ? ` · ${r.section}` : ""}</>)
                        : <span className="text-[13px] text-[var(--faint)]">
                            {t("Not enrolled")}
                          </span>}
                    </td>
                    {!centerId && <td className="text-[var(--muted)]">{r.center_name}</td>}
                    <td>{r.attendance_pct === null
                      ? <span className="text-[13px] text-[var(--faint)]">—</span>
                      : <Meter value={Number(r.attendance_pct)} />}</td>
                    <td className="text-[var(--muted)]">{fmtDate(r.admission_date)}</td>
                    <td>
                      <Badge tone={STATUS_TONE[r.status]}>
                        {t(r.status[0].toUpperCase() + r.status.slice(1))}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-[var(--muted)]">
                      {r.status_changed_on
                        ? fmtDate(r.status_changed_on)
                        : r.status === "active"
                          ? <span title={t("Active since admission")}>—</span>
                          // taken off the roll before the date began to be kept
                          : <span className="text-[12px] text-[var(--faint)]">
                              {t("Not recorded")}
                            </span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={pg.page} pages={win.pages} first={win.first} last={win.last}
          total={total} unit={t("student")} />
      </Card>
    </>
  );
}
