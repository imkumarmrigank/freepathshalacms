import { query } from "./db";
import type { DayItem, Focus, Page } from "./day-book";

const IST = "AT TIME ZONE 'Asia/Kolkata'";

export type ComputerDay = {
  total_rows: string;
  day: string; teacher_id: number; teacher: string;
  visits: number; centres: string | null; children_seen: number; minutes: number;
  attendance_marked: number; sessions: number;
  tests: number; marks: number; remarks: number; reports_filed: number;
};

/** What each computer teacher did, day by day. */
export function computerDays(
  from: string, to: string, centerId: number | null, teacherId: number | null,
  focus: Focus = null, page?: Page,
) {
  const args: unknown[] = [from, to];
  const centre = centerId ? args.push(centerId) : 0;
  const who = teacherId ? ` AND u.id = $${args.push(teacherId)}` : "";
  const atCentre = centre ? `AND v.center_id = $${centre}` : "";
  const courseAtCentre = centre ? `AND sp.center_id = $${centre}` : "";
  return query<ComputerDay>(
    `WITH visits AS (
       SELECT v.visit_date AS day, v.user_id AS person, count(*)::int AS n,
              string_agg(DISTINCT c.name, ', ') AS centres,
              sum(COALESCE(v.children_count, 0))::int AS children,
              sum(COALESCE(v.worked_minutes, 0))::int AS minutes,
              count(*) FILTER (WHERE v.report_submitted_at IS NOT NULL)::int AS filed
         FROM computer_visits v
         JOIN centers c ON c.id = v.center_id
        WHERE v.visit_date BETWEEN $1 AND $2 ${atCentre}
        GROUP BY 1, 2
     ),
     att AS (
       SELECT (a.marked_at ${IST})::date AS day, a.marked_by AS person,
              count(*)::int AS n, count(DISTINCT (a.course_id, a.att_date))::int AS sessions
         FROM computer_attendance a
         JOIN computer_courses sp ON sp.id = a.course_id
        WHERE (a.marked_at ${IST})::date BETWEEN $1 AND $2 ${courseAtCentre}
        GROUP BY 1, 2
     ),
     tests AS (
       SELECT (t.created_at ${IST})::date AS day, t.created_by AS person, count(*)::int AS n
         FROM computer_tests t
         JOIN computer_courses sp ON sp.id = t.course_id
        WHERE (t.created_at ${IST})::date BETWEEN $1 AND $2 ${courseAtCentre}
        GROUP BY 1, 2
     ),
     marks AS (
       SELECT (m.marked_at ${IST})::date AS day, m.marked_by AS person, count(*)::int AS n
         FROM computer_marks m
         JOIN computer_tests t ON t.id = m.test_id
         JOIN computer_courses sp ON sp.id = t.course_id
        WHERE (m.marked_at ${IST})::date BETWEEN $1 AND $2 ${courseAtCentre}
        GROUP BY 1, 2
     ),
     notes AS (
       SELECT (ss.remarks_updated_at ${IST})::date AS day, ss.remarks_by AS person,
              count(*)::int AS n
         FROM computer_students ss
         JOIN computer_courses sp ON sp.id = ss.course_id
        WHERE ss.remarks_updated_at IS NOT NULL
          AND (ss.remarks_updated_at ${IST})::date BETWEEN $1 AND $2 ${courseAtCentre}
        GROUP BY 1, 2
     ),
     days AS (
       SELECT day, person FROM visits
       UNION SELECT day, person FROM att
       UNION SELECT day, person FROM tests
       UNION SELECT day, person FROM marks
       UNION SELECT day, person FROM notes
       UNION SELECT n.on_date, n.user_id
               FROM staff_day_notes n WHERE n.on_date BETWEEN $1 AND $2
     )
     SELECT count(*) OVER () AS total_rows,
            to_char(d.day, 'YYYY-MM-DD') AS day, u.id AS teacher_id, u.name AS teacher,
            COALESCE(v.n, 0) AS visits, v.centres,
            COALESCE(v.children, 0) AS children_seen, COALESCE(v.minutes, 0) AS minutes,
            COALESCE(a.n, 0) AS attendance_marked, COALESCE(a.sessions, 0) AS sessions,
            COALESCE(t.n, 0) AS tests, COALESCE(m.n, 0) AS marks,
            COALESCE(nt.n, 0) AS remarks, COALESCE(v.filed, 0) AS reports_filed
       FROM days d
       JOIN users u ON u.id = d.person
       LEFT JOIN visits v ON v.day = d.day AND v.person = d.person
       LEFT JOIN att a    ON a.day = d.day AND a.person = d.person
       LEFT JOIN tests t  ON t.day = d.day AND t.person = d.person
       LEFT JOIN marks m  ON m.day = d.day AND m.person = d.person
       LEFT JOIN notes nt ON nt.day = d.day AND nt.person = d.person
      WHERE u.role = 'computer_teacher' AND NOT u.is_test ${who}
        ${focus === "visits" ? "AND COALESCE(v.n, 0) > 0" : ""}
        ${focus === "noreport" ? "AND COALESCE(v.n, 0) > COALESCE(v.filed, 0)" : ""}
        ${focus === "marked" ? "AND COALESCE(a.n, 0) > 0" : ""}
      ORDER BY d.day DESC, u.name
      ${page ? `LIMIT $${args.push(page.size)} OFFSET $${args.push(page.offset)}` : ""}`,
    args);
}

/** Everything one computer teacher did on one day, item by item. */
export function computerDayDetail(day: string, personId: number, centerId: number | null) {
  const args: unknown[] = [day, personId];
  const centre = centerId ? args.push(centerId) : 0;
  return query<DayItem>(
    `SELECT 'Centre visit' AS kind,
            to_char(v.check_in_at ${IST}, 'HH24:MI') AS at,
            c.name AS title, c.name AS centre,
            COALESCE(v.highlights, v.activities) AS detail,
            COALESCE(v.children_count, 0) || ' children'
              || CASE WHEN v.worked_minutes IS NOT NULL
                      THEN ' · ' || v.worked_minutes || ' min' ELSE '' END
              || CASE WHEN v.report_submitted_at IS NOT NULL
                      THEN ' · report filed' ELSE ' · report not filed' END AS extra,
            '/computer' AS href
       FROM computer_visits v
       JOIN centers c ON c.id = v.center_id
      WHERE v.user_id = $2 AND v.visit_date = $1
        ${centre ? `AND v.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Attendance marked',
            to_char(min(a.marked_at) ${IST}, 'HH24:MI'),
            sp.name, c.name,
            'For ' || to_char(a.att_date, 'DD Mon'),
            count(*) || ' children · '
              || count(*) FILTER (WHERE a.status = 'present') || ' present',
            '/computer/' || sp.id
       FROM computer_attendance a
       JOIN computer_courses sp ON sp.id = a.course_id
       JOIN centers c ON c.id = sp.center_id
      WHERE a.marked_by = $2 AND (a.marked_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
      GROUP BY sp.id, sp.name, c.name, a.att_date
     UNION ALL
     SELECT 'Test set',
            to_char(t.created_at ${IST}, 'HH24:MI'),
            t.title, c.name, sp.name,
            'Out of ' || t.max_marks || ' · ' || to_char(t.test_date, 'DD Mon'),
            '/computer/' || sp.id || '/tests/' || t.id
       FROM computer_tests t
       JOIN computer_courses sp ON sp.id = t.course_id
       JOIN centers c ON c.id = sp.center_id
      WHERE t.created_by = $2 AND (t.created_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Marks entered',
            to_char(min(m.marked_at) ${IST}, 'HH24:MI'),
            t.title, c.name, sp.name,
            count(*) || ' children marked',
            '/computer/' || sp.id || '/tests/' || t.id
       FROM computer_marks m
       JOIN computer_tests t ON t.id = m.test_id
       JOIN computer_courses sp ON sp.id = t.course_id
       JOIN centers c ON c.id = sp.center_id
      WHERE m.marked_by = $2 AND (m.marked_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
      GROUP BY t.id, t.title, c.name, sp.id, sp.name
     UNION ALL
     SELECT 'Remark on a child',
            to_char(ss.remarks_updated_at ${IST}, 'HH24:MI'),
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')), c.name,
            ss.remarks, sp.name, '/students/' || s.id
       FROM computer_students ss
       JOIN computer_courses sp ON sp.id = ss.course_id
       JOIN students s ON s.id = ss.student_id
       JOIN centers c ON c.id = sp.center_id
      WHERE ss.remarks_by = $2 AND (ss.remarks_updated_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
     ORDER BY 2 NULLS LAST, 1`,
    args);
}

export type ComputerReport = {
  id: number; visit_date: string; center_name: string; teacher: string | null;
  check_in: string | null; check_out: string | null; worked_minutes: number | null;
  children_count: number | null; courses_covered: string | null;
  activities: string | null; highlights: string | null; issues: string | null;
  report_submitted_at: string | null; closed_late: boolean | null;
  note_summary: string | null; note_equipment: string | null;
  note_talent: string | null; note_injuries: string | null;
  total_rows: string;
};

/**
 * The visit reports a computer teacher has filed, day by day, with their own
 * day-book entry beside each one.
 *
 * Two records of the same afternoon: the visit form, which the app asks for,
 * and what they wrote at the end of the day. Read together they say what
 * happened; read apart, neither quite does.
 */
export function computerReports(opts: {
  from: string; to: string; centerId?: number | null; teacherId?: number | null;
  limit?: number; offset?: number;
}) {
  const args: unknown[] = [opts.from, opts.to];
  const centre = opts.centerId ? ` AND v.center_id = $${args.push(opts.centerId)}` : "";
  const who = opts.teacherId ? ` AND v.user_id = $${args.push(opts.teacherId)}` : "";
  args.push(opts.limit ?? 25, opts.offset ?? 0);
  return query<ComputerReport>(
    `SELECT count(*) OVER () AS total_rows,
            v.id, to_char(v.visit_date, 'YYYY-MM-DD') AS visit_date,
            c.name AS center_name, u.name AS teacher,
            to_char(v.check_in_at ${IST}, 'HH24:MI') AS check_in,
            to_char(v.check_out_at ${IST}, 'HH24:MI') AS check_out,
            v.worked_minutes, v.children_count, v.courses_covered,
            v.activities, v.highlights, v.issues,
            to_char(v.report_submitted_at ${IST}, 'HH24:MI') AS report_submitted_at,
            v.closed_late,
            n.summary AS note_summary, n.equipment_need AS note_equipment,
            n.talent_spotted AS note_talent, n.injuries AS note_injuries
       FROM computer_visits v
       JOIN centers c ON c.id = v.center_id
       LEFT JOIN users u ON u.id = v.user_id
       LEFT JOIN staff_day_notes n ON n.user_id = v.user_id AND n.on_date = v.visit_date
      WHERE v.visit_date BETWEEN $1 AND $2
        AND NOT COALESCE(u.is_test, false) ${centre} ${who}
      ORDER BY v.visit_date DESC, c.code
      LIMIT $${args.length - 1} OFFSET $${args.length}`,
    args);
}
