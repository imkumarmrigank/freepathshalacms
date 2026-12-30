import { registerSessionFor } from "@/lib/attendance";
import { onRoll } from "@/lib/roll";
import { requireFeature } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, currentSession, listClasses, resolveCenterId } from "@/lib/queries";
import { Alert, Card, Empty, PageHeader } from "@/components/ui";
import AttendanceSheet, { type Row } from "./AttendanceSheet";
import AttendancePicker from "./AttendancePicker";
import { fmtDate, today } from "@/lib/format";
import { closeRegisterUpToYesterday } from "@/lib/attendance";
import { holidayOn } from "@/lib/calendar";
import { SIBLING_COLS, SIBLING_JOIN } from "@/lib/siblings";
import { EVENT_LABEL } from "@/lib/calendar-meta";
import { canMarkAttendance, isGlobalRole } from "@/lib/roles";
import { isSection } from "@/lib/sections";
import { getT } from "@/lib/i18n";

export default async function AttendancePage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("attendance");
  const sp = await searchParams;
  const [centers, classes, session] = await Promise.all([
    centersForUser(user), listClasses(), currentSession(),
  ]);

  const t = await getT();
  if (!session) return <Alert kind="warn">{t("No academic session is open.")}</Alert>;
  if (centers.length === 0)
    return <Alert kind="warn">{t("You are not assigned to a centre yet.")}</Alert>;

  // Close out any past day that was never filled in — those students go down as absent.
  await closeRegisterUpToYesterday();

  const centerId = resolveCenterId(user, sp.center) ?? (centers.length === 1 ? centers[0].id : null);
  const classId = Number(sp.class) || null;
  // M or E marks one section's register; left open, the whole class is listed
  const section = isSection(sp.section) ? sp.section : null;
  const attDate = sp.date || today();
  const future = attDate > today();
  const isPast = attDate < today();

  // an earlier date opens that year's register: the children who were in the
  // class then, not the ones who are in it now
  const regSession = (await registerSessionFor(attDate)) ?? session;
  const oldYear = regSession.id !== session.id;

  let rows: Row[] = [];
  if (centerId && classId) {
    rows = await query<Row>(
      `SELECT e.id AS enrollment_id, s.id AS student_id, s.enrollment_no,
              s.first_name, s.last_name, s.transport_mode, e.roll_no, e.section, a.status, a.reason,
              cf.status AS flag_status, cf.urgency AS flag_urgency, cf.raised_on AS flag_on,
              (SELECT n.reason FROM student_absence_notes n
                WHERE n.student_id = s.id AND n.cancelled_at IS NULL
                  AND $4::date BETWEEN n.start_date AND n.end_date
                ORDER BY n.id DESC LIMIT 1) AS planned_reason,
              (SELECT n.end_date FROM student_absence_notes n
                WHERE n.student_id = s.id AND n.cancelled_at IS NULL
                  AND $4::date BETWEEN n.start_date AND n.end_date
                ORDER BY n.id DESC LIMIT 1) AS planned_until,
              ${SIBLING_COLS}
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         LEFT JOIN student_attendance a
           ON a.student_id = s.id AND a.att_date = $4
         LEFT JOIN counselling_flags cf ON cf.student_id = s.id AND cf.status <> 'closed'
         ${SIBLING_JOIN}
        WHERE e.session_id = $1 AND e.class_level_id = $2 AND e.center_id = $3
          AND ${oldYear
            ? `(a.enrollment_id = e.id OR (${onRoll(true)} AND e.enrolled_on <= $4::date))`
            : onRoll(false)}
          AND ($5::text IS NULL OR e.section = $5)
        ORDER BY e.section, e.roll_no NULLS LAST, s.first_name`,
      [regSession.id, classId, centerId, attDate, section],
    );
  }

  const holiday = centerId ? await holidayOn(attDate, centerId) : null;
  const readOnly = !canMarkAttendance(user.role);
  const markedCount = rows.filter((r) => r.status).length;

  return (
    <>
      <PageHeader
        title={t("Student attendance")}
        subtitle={t("Session {s}", { s: regSession.name })
          + (markedCount
            ? " · " + t("{n} of {total} already marked for this date",
                { n: markedCount, total: rows.length })
            : "")}
      />

      <Card className="mb-4">
        <AttendancePicker
          centers={isGlobalRole(user.role) ? centers : []}
          classes={classes}
          defaults={{ center: String(centerId ?? ""), class: String(classId ?? ""), date: attDate,
            section: section ?? "" }}
        />
      </Card>

      {readOnly && (
        <div className="mb-4">
          <Alert kind="info">
            You are reading the register, not marking it — pick a centre, class and date to see
            who was in that day.
          </Alert>
        </div>
      )}

      {future && <div className="mb-4"><Alert kind="warn">Attendance cannot be marked for a future date.</Alert></div>}

      {holiday && (
        <div className="mb-4">
          <Alert kind="info">
            {fmtDate(attDate)} is on the calendar as {(EVENT_LABEL[holiday.event_type] ?? "a holiday").toLowerCase()}
            {" "}— <strong>{holiday.title}</strong>. Attendance is not taken, and this day is
            skipped by the nightly auto-absent close-out.
          </Alert>
        </div>
      )}

      {isPast && !future && !holiday && (
        <div className="mb-4">
          <Alert kind="warn">
            {fmtDate(attDate)} is closed. Present can only be given on the day itself —
            anyone left unmarked that day has already been recorded as absent. A closed day
            can still be corrected to absent, with the reason.
          </Alert>
        </div>
      )}

      {!centerId || !classId ? (
        <Card pad={false}>
          <Empty title={t("Choose a class")}
            hint={t("Pick the centre, class and date above to load the roster.")} />
        </Card>
      ) : rows.length === 0 ? (
        <Card pad={false}>
          <Empty title={t("No students in this class")}
            hint={t("Nobody is enrolled in this class for the selected centre and session.")} />
        </Card>
      ) : (
        // The sheet holds the marks in its own state, keyed by enrolment. A
        // different centre, class, section or date is a different register, so
        // the key starts it again rather than letting it carry the last one's
        // marks — which is what made a freshly picked class look unmarked.
        <AttendanceSheet
          key={`${centerId}-${classId}-${section ?? "all"}-${attDate}`}
          rows={rows} attDate={attDate} sessionId={regSession.id}
          classLevelId={classId} centerId={centerId}
          locked={future || Boolean(holiday) || readOnly}
          isPast={isPast}
          showSection={!section}
        />
      )}
    </>
  );
}
