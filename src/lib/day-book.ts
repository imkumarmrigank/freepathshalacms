import "server-only";
import { one, query } from "./db";
import { NOTE_COLUMNS, type StaffNote } from "./day-note-meta";

/** What a day book is narrowed to, beyond the dates and the person. */
export type Focus = string | null;

/** A page of a day book — the shape {@link pageFrom} already returns. */
export type Page = { size: number; offset: number };

/**
 * A day's work, person by person.
 *
 * Both the auditor's and the mentor's day are read the same way: by the day
 * the work was *entered*, not the day it is filed under. A mentor who spends
 * Friday writing up a fortnight of visits has worked on Friday, and until this
 * page existed that Friday looked empty — which is exactly how a week of
 * recorded meetings came to look like missing data.
 */

const IST = "AT TIME ZONE 'Asia/Kolkata'";

export type AuditorDay = {
  total_rows: string;
  day: string; auditor_id: number; auditor: string;
  visits_filed: number; visits_made: number; centres: string | null;
  children_seen: number; avg_score: number | null;
  suggestions: number; replies: number; verified: number; scheduled: number;
};

/** What each auditor did, day by day. */
export function auditorDays(
  from: string, to: string, centerId: number | null, auditorId: number | null,
  focus: Focus = null, page?: Page,
) {
  const args: unknown[] = [from, to];
  const centre = centerId ? ` AND v.center_id = $${args.push(centerId)}` : "";
  const who = auditorId ? ` AND u.id = $${args.push(auditorId)}` : "";
  return query<AuditorDay>(
    `WITH visits AS (
       SELECT (v.created_at ${IST})::date AS day, v.auditor_id AS person,
              count(*)::int AS filed,
              count(*) FILTER (WHERE v.visited_on = (v.created_at ${IST})::date)::int AS same_day,
              string_agg(DISTINCT c.name, ', ') AS centres,
              sum(COALESCE(v.children_present, 0))::int AS children,
              round(avg(v.score_pct))::int AS avg_score
         FROM audit_visits v
         JOIN centers c ON c.id = v.center_id
        WHERE (v.created_at ${IST})::date BETWEEN $1 AND $2 ${centre}
        GROUP BY 1, 2
     ),
     made AS (
       SELECT v.visited_on AS day, v.auditor_id AS person, count(*)::int AS n
         FROM audit_visits v
        WHERE v.visited_on BETWEEN $1 AND $2 ${centre}
        GROUP BY 1, 2
     ),
     sugg AS (
       SELECT (s.created_at ${IST})::date AS day, s.raised_by AS person, count(*)::int AS n
         FROM audit_suggestions s
        WHERE (s.created_at ${IST})::date BETWEEN $1 AND $2
          ${centerId ? `AND s.center_id = $3` : ""}
        GROUP BY 1, 2
     ),
     replies AS (
       SELECT (r.created_at ${IST})::date AS day, r.author_id AS person, count(*)::int AS n
         FROM audit_replies r
        WHERE (r.created_at ${IST})::date BETWEEN $1 AND $2
        GROUP BY 1, 2
     ),
     verified AS (
       SELECT s.verified_on AS day, s.verified_by AS person, count(*)::int AS n
         FROM audit_suggestions s
        WHERE s.verified_on BETWEEN $1 AND $2
        GROUP BY 1, 2
     ),
     booked AS (
       SELECT (v.created_at ${IST})::date AS day, v.scheduled_by AS person, count(*)::int AS n
         FROM audit_visits v
        WHERE v.scheduled_for IS NOT NULL
          AND (v.created_at ${IST})::date BETWEEN $1 AND $2 ${centre}
        GROUP BY 1, 2
     ),
     days AS (
       SELECT day, person FROM visits
       UNION SELECT day, person FROM made
       UNION SELECT day, person FROM sugg
       UNION SELECT day, person FROM replies
       UNION SELECT day, person FROM verified
       UNION SELECT day, person FROM booked
       UNION SELECT n.on_date, n.user_id
               FROM staff_day_notes n WHERE n.on_date BETWEEN $1 AND $2
     )
     SELECT count(*) OVER () AS total_rows,
            to_char(d.day, 'YYYY-MM-DD') AS day, u.id AS auditor_id, u.name AS auditor,
            COALESCE(v.filed, 0) AS visits_filed, COALESCE(m.n, 0) AS visits_made,
            v.centres, COALESCE(v.children, 0) AS children_seen, v.avg_score,
            COALESCE(s.n, 0) AS suggestions, COALESCE(r.n, 0) AS replies,
            COALESCE(ve.n, 0) AS verified, COALESCE(b.n, 0) AS scheduled
       FROM days d
       JOIN users u ON u.id = d.person
       LEFT JOIN visits v   ON v.day = d.day AND v.person = d.person
       LEFT JOIN made m     ON m.day = d.day AND m.person = d.person
       LEFT JOIN sugg s     ON s.day = d.day AND s.person = d.person
       LEFT JOIN replies r  ON r.day = d.day AND r.person = d.person
       LEFT JOIN verified ve ON ve.day = d.day AND ve.person = d.person
       LEFT JOIN booked b   ON b.day = d.day AND b.person = d.person
      WHERE u.role = 'auditor' AND NOT u.is_test ${who}
        ${focus === "visits" ? "AND COALESCE(v.filed, 0) > 0" : ""}
        ${focus === "suggestions" ? "AND COALESCE(s.n, 0) > 0" : ""}
        ${focus === "late" ? "AND COALESCE(m.n, 0) = 0 AND COALESCE(v.filed, 0) > 0" : ""}
      ORDER BY d.day DESC, u.name
      ${page ? `LIMIT $${args.push(page.size)} OFFSET $${args.push(page.offset)}` : ""}`,
    args);
}

export type MentorDay = {
  total_rows: string;
  day: string; mentor_id: number; mentor: string;
  written_up: number; meeting_dates: number; oldest_meeting: string | null;
  met_today: number; children: number; centres: string | null;
  follow_ups_promised: number; flags_raised: number;
  counselling_steps: number; feedback: number;
};

/** What each mentor did, day by day. */
export function mentorDays(
  from: string, to: string, centerId: number | null, mentorId: number | null,
  focus: Focus = null, page?: Page,
) {
  const args: unknown[] = [from, to];
  const centre = centerId ? ` AND i.center_id = $${args.push(centerId)}` : "";
  const who = mentorId ? ` AND u.id = $${args.push(mentorId)}` : "";
  const centreNo = centerId ? 3 : 0;
  return query<MentorDay>(
    `WITH written AS (
       SELECT (i.created_at ${IST})::date AS day, i.mentor_id AS person,
              count(*)::int AS n,
              count(DISTINCT i.interaction_date)::int AS dates,
              to_char(min(i.interaction_date), 'YYYY-MM-DD') AS oldest,
              count(DISTINCT i.student_id)::int AS children,
              string_agg(DISTINCT c.name, ', ') AS centres,
              count(*) FILTER (WHERE i.follow_up_required)::int AS follow_ups
         FROM ptm_interactions i
         JOIN centers c ON c.id = i.center_id
        WHERE (i.created_at ${IST})::date BETWEEN $1 AND $2 ${centre}
        GROUP BY 1, 2
     ),
     held AS (
       SELECT i.interaction_date AS day, i.mentor_id AS person, count(*)::int AS n
         FROM ptm_interactions i
        WHERE i.interaction_date BETWEEN $1 AND $2 ${centre}
        GROUP BY 1, 2
     ),
     flags AS (
       SELECT f.raised_on AS day, f.raised_by AS person, count(*)::int AS n
         FROM counselling_flags f
        WHERE f.raised_on BETWEEN $1 AND $2
          ${centreNo ? `AND f.center_id = $${centreNo}` : ""}
        GROUP BY 1, 2
     ),
     steps AS (
       SELECT a.acted_on AS day, a.acted_by AS person, count(*)::int AS n
         FROM counselling_actions a
        WHERE a.acted_on BETWEEN $1 AND $2
        GROUP BY 1, 2
     ),
     feedback AS (
       SELECT (fb.created_at ${IST})::date AS day, fb.mentor_id AS person, count(*)::int AS n
         FROM centre_feedback fb
        WHERE fb.status = 'submitted' AND (fb.created_at ${IST})::date BETWEEN $1 AND $2
          ${centreNo ? `AND fb.center_id = $${centreNo}` : ""}
        GROUP BY 1, 2
     ),
     days AS (
       SELECT day, person FROM written
       UNION SELECT day, person FROM held
       UNION SELECT day, person FROM flags
       UNION SELECT day, person FROM steps
       UNION SELECT day, person FROM feedback
       UNION SELECT n.on_date, n.user_id
               FROM staff_day_notes n WHERE n.on_date BETWEEN $1 AND $2
     )
     SELECT count(*) OVER () AS total_rows,
            to_char(d.day, 'YYYY-MM-DD') AS day, u.id AS mentor_id, u.name AS mentor,
            COALESCE(w.n, 0) AS written_up, COALESCE(w.dates, 0) AS meeting_dates,
            w.oldest AS oldest_meeting, COALESCE(h.n, 0) AS met_today,
            COALESCE(w.children, 0) AS children, w.centres,
            COALESCE(w.follow_ups, 0) AS follow_ups_promised,
            COALESCE(fl.n, 0) AS flags_raised, COALESCE(st.n, 0) AS counselling_steps,
            COALESCE(fb.n, 0) AS feedback
       FROM days d
       JOIN users u ON u.id = d.person
       LEFT JOIN written w  ON w.day = d.day AND w.person = d.person
       LEFT JOIN held h     ON h.day = d.day AND h.person = d.person
       LEFT JOIN flags fl   ON fl.day = d.day AND fl.person = d.person
       LEFT JOIN steps st   ON st.day = d.day AND st.person = d.person
       LEFT JOIN feedback fb ON fb.day = d.day AND fb.person = d.person
      WHERE u.role = 'mentor' AND NOT u.is_test ${who}
        ${focus === "written" ? "AND COALESCE(w.n, 0) > 0" : ""}
        ${focus === "backdated" ? "AND w.oldest IS NOT NULL AND w.oldest < to_char(d.day, 'YYYY-MM-DD')" : ""}
        ${focus === "counselling" ? "AND (COALESCE(fl.n, 0) > 0 OR COALESCE(st.n, 0) > 0)" : ""}
      ORDER BY d.day DESC, u.name
      ${page ? `LIMIT $${args.push(page.size)} OFFSET $${args.push(page.offset)}` : ""}`,
    args);
}

/** The people who appear in a day book, for its picker. */
export function dayBookPeople(role: "auditor" | "mentor" | "sports_teacher" | "computer_teacher") {
  return query<{ id: number; name: string; is_active: boolean }>(
    `SELECT id, name, is_active FROM users WHERE role = $1 AND NOT is_test
      ORDER BY is_active DESC, name`, [role]);
}

/** One item of work, whatever kind it was — the day book's detail. */
export type DayItem = {
  kind: string; at: string | null; title: string; centre: string | null;
  detail: string | null; extra: string | null; href: string | null;
};

/**
 * Everything one auditor did on one day, item by item.
 *
 * The day book counts; this says what the counts were made of — which visit,
 * which centre, what was asked for. Read by the day the work was entered, as
 * the counts are, so the two always agree.
 */
export function auditorDayDetail(day: string, personId: number, centerId: number | null) {
  const args: unknown[] = [day, personId];
  const centre = centerId ? args.push(centerId) : 0;
  return query<DayItem>(
    `SELECT 'Visit filed' AS kind,
            to_char(v.created_at ${IST}, 'HH24:MI') AS at,
            c.name AS title, c.name AS centre,
            CASE WHEN v.visited_on = (v.created_at ${IST})::date
                 THEN 'Visited and filed the same day'
                 ELSE 'Visit of ' || to_char(v.visited_on, 'DD Mon') END AS detail,
            COALESCE(round(v.score_pct)::text || '% · ' || v.overall, v.status) AS extra,
            '/audits/' || v.id AS href
       FROM audit_visits v
       JOIN centers c ON c.id = v.center_id
      WHERE v.auditor_id = $2 AND (v.created_at ${IST})::date = $1
        ${centre ? `AND v.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Suggestion raised',
            to_char(s.created_at ${IST}, 'HH24:MI'),
            s.title, c.name, s.detail,
            initcap(s.priority) || CASE WHEN s.due_on IS NOT NULL
                 THEN ' · due ' || to_char(s.due_on, 'DD Mon') ELSE '' END,
            '/audits/suggestions/' || s.id
       FROM audit_suggestions s
       JOIN centers c ON c.id = s.center_id
      WHERE s.raised_by = $2 AND (s.created_at ${IST})::date = $1
        ${centre ? `AND s.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Reply written',
            to_char(r.created_at ${IST}, 'HH24:MI'),
            s.title, c.name, r.body,
            CASE WHEN r.set_status IS NOT NULL THEN 'Moved to ' || r.set_status END,
            '/audits/suggestions/' || s.id
       FROM audit_replies r
       JOIN audit_suggestions s ON s.id = r.suggestion_id
       JOIN centers c ON c.id = s.center_id
      WHERE r.author_id = $2 AND (r.created_at ${IST})::date = $1
        ${centre ? `AND s.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Claim verified', NULL, s.title, c.name, s.detail,
            COALESCE(initcap(s.verdict), 'verified'),
            '/audits/suggestions/' || s.id
       FROM audit_suggestions s
       JOIN centers c ON c.id = s.center_id
      WHERE s.verified_by = $2 AND s.verified_on = $1
        ${centre ? `AND s.center_id = $${centre}` : ""}
     ORDER BY 2 NULLS LAST, 1`,
    args);
}

/** Everything one mentor did on one day, item by item. */
export function mentorDayDetail(day: string, personId: number, centerId: number | null) {
  const args: unknown[] = [day, personId];
  const centre = centerId ? args.push(centerId) : 0;
  return query<DayItem>(
    `SELECT 'Meeting written up' AS kind,
            to_char(i.created_at ${IST}, 'HH24:MI') AS at,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS title,
            c.name AS centre,
            CASE WHEN i.interaction_date = (i.created_at ${IST})::date
                 THEN 'Met the same day'
                 ELSE 'Meeting of ' || to_char(i.interaction_date, 'DD Mon') END AS detail,
            initcap(i.parent_present) || ' · ' || initcap(i.engagement)
              || CASE WHEN i.follow_up_required THEN ' · follow-up promised' ELSE '' END AS extra,
            '/ptm/' || i.id AS href
       FROM ptm_interactions i
       JOIN students s ON s.id = i.student_id
       JOIN centers c ON c.id = i.center_id
      WHERE i.mentor_id = $2 AND (i.created_at ${IST})::date = $1
        ${centre ? `AND i.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Counselling step', NULL,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')),
            c.name, a.note,
            CASE a.kind WHEN 'picked_up' THEN 'Picked up'
                        WHEN 'note' THEN 'Followed up'
                        WHEN 'closed' THEN 'Closed'
                        ELSE 'Reopened' END,
            '/students/' || s.id
       FROM counselling_actions a
       JOIN counselling_flags f ON f.id = a.flag_id
       JOIN students s ON s.id = f.student_id
       JOIN centers c ON c.id = f.center_id
      WHERE a.acted_by = $2 AND a.acted_on = $1
        ${centre ? `AND f.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Child referred', NULL,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')),
            c.name, f.note, array_to_string(f.reasons, ', '),
            '/students/' || s.id
       FROM counselling_flags f
       JOIN students s ON s.id = f.student_id
       JOIN centers c ON c.id = f.center_id
      WHERE f.raised_by = $2 AND f.raised_on = $1
        ${centre ? `AND f.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Centre feedback',
            to_char(fb.created_at ${IST}, 'HH24:MI'),
            c.name, c.name, fb.working_well,
            'Rated ' || CASE WHEN fb.rating IS NOT NULL THEN fb.rating || ' of 5'
                             ELSE to_char(fb.overall_score, 'FM0.00') || ' of 3' END
              || CASE WHEN fb.urgent THEN ' · urgent' ELSE '' END,
            '/centre-feedback'
       FROM centre_feedback fb
       JOIN centers c ON c.id = fb.center_id
      WHERE fb.status = 'submitted' AND fb.mentor_id = $2 AND (fb.created_at ${IST})::date = $1
        ${centre ? `AND fb.center_id = $${centre}` : ""}
     ORDER BY 2 NULLS LAST, 1`,
    args);
}

export type SportsDay = {
  total_rows: string;
  day: string; teacher_id: number; teacher: string;
  visits: number; centres: string | null; children_seen: number; minutes: number;
  attendance_marked: number; sessions: number;
  tests: number; marks: number; remarks: number; reports_filed: number;
};

/** What each sports teacher did, day by day. */
export function sportsDays(
  from: string, to: string, centerId: number | null, teacherId: number | null,
  focus: Focus = null, page?: Page,
) {
  const args: unknown[] = [from, to];
  const centre = centerId ? args.push(centerId) : 0;
  const who = teacherId ? ` AND u.id = $${args.push(teacherId)}` : "";
  const atCentre = centre ? `AND v.center_id = $${centre}` : "";
  const sportAtCentre = centre ? `AND sp.center_id = $${centre}` : "";
  return query<SportsDay>(
    `WITH visits AS (
       SELECT v.visit_date AS day, v.user_id AS person, count(*)::int AS n,
              string_agg(DISTINCT c.name, ', ') AS centres,
              sum(COALESCE(v.children_count, 0))::int AS children,
              sum(COALESCE(v.worked_minutes, 0))::int AS minutes,
              count(*) FILTER (WHERE v.report_submitted_at IS NOT NULL)::int AS filed
         FROM sports_visits v
         JOIN centers c ON c.id = v.center_id
        WHERE v.visit_date BETWEEN $1 AND $2 ${atCentre}
        GROUP BY 1, 2
     ),
     att AS (
       SELECT (a.marked_at ${IST})::date AS day, a.marked_by AS person,
              count(*)::int AS n, count(DISTINCT (a.sport_id, a.att_date))::int AS sessions
         FROM sport_attendance a
         JOIN sports sp ON sp.id = a.sport_id
        WHERE (a.marked_at ${IST})::date BETWEEN $1 AND $2 ${sportAtCentre}
        GROUP BY 1, 2
     ),
     tests AS (
       SELECT (t.created_at ${IST})::date AS day, t.created_by AS person, count(*)::int AS n
         FROM sport_tests t
         JOIN sports sp ON sp.id = t.sport_id
        WHERE (t.created_at ${IST})::date BETWEEN $1 AND $2 ${sportAtCentre}
        GROUP BY 1, 2
     ),
     marks AS (
       SELECT (m.marked_at ${IST})::date AS day, m.marked_by AS person, count(*)::int AS n
         FROM sport_marks m
         JOIN sport_tests t ON t.id = m.test_id
         JOIN sports sp ON sp.id = t.sport_id
        WHERE (m.marked_at ${IST})::date BETWEEN $1 AND $2 ${sportAtCentre}
        GROUP BY 1, 2
     ),
     notes AS (
       SELECT (ss.remarks_updated_at ${IST})::date AS day, ss.remarks_by AS person,
              count(*)::int AS n
         FROM sport_students ss
         JOIN sports sp ON sp.id = ss.sport_id
        WHERE ss.remarks_updated_at IS NOT NULL
          AND (ss.remarks_updated_at ${IST})::date BETWEEN $1 AND $2 ${sportAtCentre}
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
      WHERE u.role = 'sports_teacher' AND NOT u.is_test ${who}
        ${focus === "visits" ? "AND COALESCE(v.n, 0) > 0" : ""}
        ${focus === "noreport" ? "AND COALESCE(v.n, 0) > COALESCE(v.filed, 0)" : ""}
        ${focus === "marked" ? "AND COALESCE(a.n, 0) > 0" : ""}
      ORDER BY d.day DESC, u.name
      ${page ? `LIMIT $${args.push(page.size)} OFFSET $${args.push(page.offset)}` : ""}`,
    args);
}

/** Everything one sports teacher did on one day, item by item. */
export function sportsDayDetail(day: string, personId: number, centerId: number | null) {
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
            '/sports' AS href
       FROM sports_visits v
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
            '/sports/' || sp.id
       FROM sport_attendance a
       JOIN sports sp ON sp.id = a.sport_id
       JOIN centers c ON c.id = sp.center_id
      WHERE a.marked_by = $2 AND (a.marked_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
      GROUP BY sp.id, sp.name, c.name, a.att_date
     UNION ALL
     SELECT 'Test set',
            to_char(t.created_at ${IST}, 'HH24:MI'),
            t.title, c.name, sp.name,
            'Out of ' || t.max_marks || ' · ' || to_char(t.test_date, 'DD Mon'),
            '/sports/' || sp.id || '/tests/' || t.id
       FROM sport_tests t
       JOIN sports sp ON sp.id = t.sport_id
       JOIN centers c ON c.id = sp.center_id
      WHERE t.created_by = $2 AND (t.created_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
     UNION ALL
     SELECT 'Marks entered',
            to_char(min(m.marked_at) ${IST}, 'HH24:MI'),
            t.title, c.name, sp.name,
            count(*) || ' children marked',
            '/sports/' || sp.id || '/tests/' || t.id
       FROM sport_marks m
       JOIN sport_tests t ON t.id = m.test_id
       JOIN sports sp ON sp.id = t.sport_id
       JOIN centers c ON c.id = sp.center_id
      WHERE m.marked_by = $2 AND (m.marked_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
      GROUP BY t.id, t.title, c.name, sp.id, sp.name
     UNION ALL
     SELECT 'Remark on a child',
            to_char(ss.remarks_updated_at ${IST}, 'HH24:MI'),
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')), c.name,
            ss.remarks, sp.name, '/students/' || s.id
       FROM sport_students ss
       JOIN sports sp ON sp.id = ss.sport_id
       JOIN students s ON s.id = ss.student_id
       JOIN centers c ON c.id = sp.center_id
      WHERE ss.remarks_by = $2 AND (ss.remarks_updated_at ${IST})::date = $1
        ${centre ? `AND sp.center_id = $${centre}` : ""}
     ORDER BY 2 NULLS LAST, 1`,
    args);
}

export type TeacherDay = {
  total_rows: string;
  day: string; teacher_id: number; teacher: string; center_name: string | null;
  check_in: string | null; check_out: string | null; minutes: number | null;
  by_hand: boolean | null; away_reason: string | null; distance_m: number | null;
  classes_marked: number; present: number; absent: number; children: number;
  notes_written: number; chapters: string | null;
};

/**
 * A teacher's day: when they were at the centre, what the register came to,
 * and whether they wrote up the lesson. The three things a centre manager
 * asks about a day, in one row.
 */
export function teacherDays(
  from: string, to: string, centerId: number | null, teacherId: number | null,
  focus: Focus = null, page?: Page,
) {
  const args: unknown[] = [from, to];
  const centre = centerId ? args.push(centerId) : 0;
  const who = teacherId ? ` AND u.id = $${args.push(teacherId)}` : "";
  return query<TeacherDay>(
    `WITH punch AS (
       SELECT a.att_date AS day, a.user_id AS person,
              to_char(a.check_in_at ${IST}, 'HH24:MI') AS check_in,
              to_char(a.check_out_at ${IST}, 'HH24:MI') AS check_out,
              a.worked_minutes AS minutes, a.by_hand, a.away_reason,
              a.check_in_distance_m AS distance_m
         FROM staff_attendance a
        WHERE a.att_date BETWEEN $1 AND $2
          ${centre ? `AND a.center_id = $${centre}` : ""}
     ),
     reg AS (
       SELECT (s.marked_at ${IST})::date AS day, s.marked_by AS person,
              count(DISTINCT s.class_level_id)::int AS classes,
              count(*) FILTER (WHERE s.status = 'present')::int AS present,
              count(*) FILTER (WHERE s.status = 'absent')::int AS absent,
              count(*)::int AS children
         FROM student_attendance s
        WHERE (s.marked_at ${IST})::date BETWEEN $1 AND $2 AND s.marked_by IS NOT NULL
          ${centre ? `AND s.center_id = $${centre}` : ""}
        GROUP BY 1, 2
     ),
     notes AS (
       SELECT n.on_date AS day, n.user_id AS person, count(*)::int AS n,
              string_agg(DISTINCT NULLIF(n.chapter, ''), '; ') AS chapters
         FROM teacher_day_notes n
        WHERE n.on_date BETWEEN $1 AND $2
          ${centre ? `AND n.center_id = $${centre}` : ""}
        GROUP BY 1, 2
     ),
     days AS (
       SELECT day, person FROM punch
       UNION SELECT day, person FROM reg
       UNION SELECT day, person FROM notes
     )
     SELECT count(*) OVER () AS total_rows,
            to_char(d.day, 'YYYY-MM-DD') AS day, u.id AS teacher_id, u.name AS teacher,
            c.name AS center_name,
            p.check_in, p.check_out, p.minutes, p.by_hand, p.away_reason, p.distance_m,
            COALESCE(r.classes, 0) AS classes_marked,
            COALESCE(r.present, 0) AS present, COALESCE(r.absent, 0) AS absent,
            COALESCE(r.children, 0) AS children,
            COALESCE(n.n, 0) AS notes_written, n.chapters
       FROM days d
       JOIN users u ON u.id = d.person
       LEFT JOIN centers c ON c.id = u.center_id
       LEFT JOIN punch p ON p.day = d.day AND p.person = d.person
       LEFT JOIN reg r   ON r.day = d.day AND r.person = d.person
       LEFT JOIN notes n ON n.day = d.day AND n.person = d.person
      WHERE u.role IN ('teacher', 'backup_teacher') AND NOT u.is_test ${who}
        ${focus === "unwritten" ? "AND COALESCE(n.n, 0) = 0" : ""}
        ${focus === "written" ? "AND COALESCE(n.n, 0) > 0" : ""}
        ${focus === "nocheckin" ? "AND p.check_in IS NULL" : ""}
        ${focus === "byhand" ? "AND p.by_hand" : ""}
        ${focus === "unmarked" ? "AND COALESCE(r.classes, 0) = 0" : ""}
      ORDER BY d.day DESC, u.name
      ${page ? `LIMIT $${args.push(page.size)} OFFSET $${args.push(page.offset)}` : ""}`,
    args);
}

export type TeacherNote = {
  id: number; class_name: string | null; subject: string | null;
  chapter: string | null; chapter_detail: string | null;
  homework: string | null; homework_detail: string | null;
  equipment: string | null; equipment_result: string | null;
  other_work: string | null; support_needed: string | null;
  extra_activity: string | null; extra_detail: string | null; updated_at: string;
};

/** One teacher's day in full: the punch, the register, and what they wrote. */
export async function teacherDayDetail(day: string, personId: number) {
  const [punch, byClass, reasons, notes] = await Promise.all([
    query<{
      check_in: string | null; check_out: string | null; minutes: number | null;
      status: string | null; by_hand: boolean | null; away_reason: string | null;
      distance_m: number | null; center_name: string | null;
      spells: { in: string; out: string | null; minutes: number | null }[] | null;
    }>(
      `SELECT to_char(a.check_in_at ${IST}, 'HH24:MI') AS check_in,
              to_char(a.check_out_at ${IST}, 'HH24:MI') AS check_out,
              a.worked_minutes AS minutes, a.status, a.by_hand, a.away_reason,
              a.check_in_distance_m AS distance_m, c.name AS center_name,
              (SELECT json_agg(json_build_object(
                        'in', to_char(p.check_in_at ${IST}, 'HH24:MI'),
                        'out', to_char(p.check_out_at ${IST}, 'HH24:MI'),
                        'minutes', p.worked_minutes) ORDER BY p.check_in_at)
                 FROM staff_punches p
                WHERE p.user_id = a.user_id AND p.att_date = a.att_date) AS spells
         FROM staff_attendance a
         LEFT JOIN centers c ON c.id = a.center_id
        WHERE a.user_id = $2 AND a.att_date = $1`, [day, personId]),
    query<{
      class_name: string; section: string | null; present: number; absent: number;
      roll: number; marked_at: string | null;
    }>(
      `SELECT cl.name AS class_name,
              string_agg(DISTINCT e.section, '/') AS section,
              count(*) FILTER (WHERE s.status = 'present')::int AS present,
              count(*) FILTER (WHERE s.status = 'absent')::int  AS absent,
              count(*)::int AS roll,
              to_char(min(s.marked_at) ${IST}, 'HH24:MI') AS marked_at
         FROM student_attendance s
         JOIN class_levels cl ON cl.id = s.class_level_id
         LEFT JOIN enrollments e ON e.student_id = s.student_id
                               AND e.session_id = s.session_id
        WHERE s.marked_by = $2 AND s.att_date = $1
        GROUP BY cl.id, cl.sequence, cl.name ORDER BY cl.sequence`, [day, personId]),
    query<{ reason: string; n: number; children: string | null }>(
      `SELECT COALESCE(s.reason, 'No reason given') AS reason, count(*)::int AS n,
              string_agg(trim(st.first_name || ' ' || COALESCE(st.last_name, '')), ', '
                         ORDER BY st.first_name) AS children
         FROM student_attendance s
         JOIN students st ON st.id = s.student_id
        WHERE s.marked_by = $2 AND s.att_date = $1 AND s.status IN ('absent', 'leave')
        GROUP BY 1 ORDER BY 2 DESC`, [day, personId]),
    query<TeacherNote>(
      `SELECT n.id, cl.name AS class_name, n.subject, n.chapter, n.chapter_detail,
              n.homework, n.homework_detail, n.equipment, n.equipment_result,
              n.other_work, n.support_needed, n.extra_activity, n.extra_detail,
              to_char(n.updated_at ${IST}, 'HH24:MI') AS updated_at
         FROM teacher_day_notes n
         LEFT JOIN class_levels cl ON cl.id = n.class_level_id
        WHERE n.user_id = $2 AND n.on_date = $1
        ORDER BY cl.sequence NULLS FIRST`, [day, personId]),
  ]);
  return { punch: punch[0] ?? null, byClass, reasons, notes };
}

/** One person's own account of a day, whatever their role asks them. */
export function staffNoteOn(day: string, personId: number) {
  return one<StaffNote>(
    `SELECT id, role, to_char(on_date, 'YYYY-MM-DD') AS on_date,
            to_char(updated_at ${IST}, 'HH24:MI') AS updated_at,
            ${NOTE_COLUMNS.join(", ")}
       FROM staff_day_notes WHERE user_id = $2 AND on_date = $1`,
    [day, personId]);
}

/** Which days in a period a person wrote up, for the day book's own column. */
export function staffNoteDays(from: string, to: string, personIds?: number[]) {
  const args: unknown[] = [from, to];
  const who = personIds?.length ? ` AND user_id = ANY($${args.push(personIds)})` : "";
  return query<{ day: string; user_id: number; summary: string | null }>(
    `SELECT to_char(on_date, 'YYYY-MM-DD') AS day, user_id, summary
       FROM staff_day_notes
      WHERE on_date BETWEEN $1 AND $2 ${who}`, args);
}

export type SportsReport = {
  id: number; visit_date: string; center_name: string; teacher: string | null;
  check_in: string | null; check_out: string | null; worked_minutes: number | null;
  children_count: number | null; sports_covered: string | null;
  activities: string | null; highlights: string | null; issues: string | null;
  report_submitted_at: string | null; closed_late: boolean | null;
  note_summary: string | null; note_equipment: string | null;
  note_talent: string | null; note_injuries: string | null;
  total_rows: string;
};

/**
 * The visit reports a sports teacher has filed, day by day, with their own
 * day-book entry beside each one.
 *
 * Two records of the same afternoon: the visit form, which the app asks for,
 * and what they wrote at the end of the day. Read together they say what
 * happened; read apart, neither quite does.
 */
export function sportsReports(opts: {
  from: string; to: string; centerId?: number | null; teacherId?: number | null;
  limit?: number; offset?: number;
}) {
  const args: unknown[] = [opts.from, opts.to];
  const centre = opts.centerId ? ` AND v.center_id = $${args.push(opts.centerId)}` : "";
  const who = opts.teacherId ? ` AND v.user_id = $${args.push(opts.teacherId)}` : "";
  args.push(opts.limit ?? 25, opts.offset ?? 0);
  return query<SportsReport>(
    `SELECT count(*) OVER () AS total_rows,
            v.id, to_char(v.visit_date, 'YYYY-MM-DD') AS visit_date,
            c.name AS center_name, u.name AS teacher,
            to_char(v.check_in_at ${IST}, 'HH24:MI') AS check_in,
            to_char(v.check_out_at ${IST}, 'HH24:MI') AS check_out,
            v.worked_minutes, v.children_count, v.sports_covered,
            v.activities, v.highlights, v.issues,
            to_char(v.report_submitted_at ${IST}, 'HH24:MI') AS report_submitted_at,
            v.closed_late,
            n.summary AS note_summary, n.equipment_need AS note_equipment,
            n.talent_spotted AS note_talent, n.injuries AS note_injuries
       FROM sports_visits v
       JOIN centers c ON c.id = v.center_id
       LEFT JOIN users u ON u.id = v.user_id
       LEFT JOIN staff_day_notes n ON n.user_id = v.user_id AND n.on_date = v.visit_date
      WHERE v.visit_date BETWEEN $1 AND $2
        AND NOT COALESCE(u.is_test, false) ${centre} ${who}
      ORDER BY v.visit_date DESC, c.code
      LIMIT $${args.length - 1} OFFSET $${args.length}`,
    args);
}
