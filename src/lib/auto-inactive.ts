import "server-only";
import { one, query, tx } from "./db";
import { today } from "./format";
import { fmtDate } from "./format";

/**
 * A child who has stopped coming is taken off the register without anyone
 * having to remember to do it, and the reason is written on them.
 *
 *  1. Absent for more than 30 days: nothing but absences since the last day they
 *     were present, and the class is still taking its register, so a centre that
 *     simply stopped marking never empties itself.
 *  2. A teacher said the child would be away from one date to another. Nothing is
 *     done while they are away; if they are not marked present within 7 days of
 *     the end date, they go off the roll with that reason.
 *
 * Off the roll means status "inactive": their enrolment, marks and history stay,
 * and an administrator can bring them back from the Inactive students list.
 */
export const ABSENT_LIMIT_DAYS = 30;
export const RETURN_GRACE_DAYS = 7;

export type InactiveCandidate = {
  studentId: number; name: string; enrollmentNo: string; centre: string;
  rule: "long-absence" | "did-not-return"; remark: string;
};

// Pure date arithmetic on a YYYY-MM-DD string, in UTC so any timezone agrees.
function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const day = (v: unknown) => String(v).slice(0, 10);

let doneFor: string | null = null;
let running: Promise<number> | null = null;

/** Who would be made inactive on this date. Reads only. */
export async function inactiveCandidates(on = today()): Promise<InactiveCandidate[]> {
  const cutLong = addDays(on, -(ABSENT_LIMIT_DAYS + 1));   // last present on or before this = more than 30 days
  const cutWeek = addDays(on, -RETURN_GRACE_DAYS);
  const cutBack = addDays(on, -(RETURN_GRACE_DAYS + 1));    // a leave that ended on or before this has run out its 7 days
  const presentSet = "('present','late','half_day')";

  // classes whose register is clearly still in use: someone was present this week
  const live = `EXISTS (SELECT 1 FROM student_attendance lc
                          WHERE lc.center_id = e.center_id AND lc.class_level_id = e.class_level_id
                            AND lc.att_date >= $1 AND lc.status IN ${presentSet})`;

  const longRows = await query<{
    id: number; name: string; enrollment_no: string; centre: string; base: string; ever: boolean;
  }>(
    `SELECT s.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
            s.enrollment_no, c.name AS centre,
            COALESCE(lp.d, e.enrolled_on) AS base, (lp.d IS NOT NULL) AS ever
       FROM students s
       JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
       JOIN academic_sessions ses ON ses.id = e.session_id AND ses.is_current
       JOIN centers c ON c.id = s.center_id
       LEFT JOIN (SELECT student_id, max(att_date) AS d FROM student_attendance
                   WHERE status IN ${presentSet} GROUP BY student_id) lp ON lp.student_id = s.id
      WHERE s.status = 'active'
        AND COALESCE(lp.d, e.enrolled_on) <= $2
        AND EXISTS (SELECT 1 FROM student_attendance a
                     WHERE a.student_id = s.id AND a.att_date >= $1 AND a.status = 'absent')
        AND ${live}
        AND NOT EXISTS (SELECT 1 FROM student_absence_notes n
                         WHERE n.student_id = s.id AND n.cancelled_at IS NULL
                           AND n.start_date <= $3 AND n.end_date >= $1)
      ORDER BY c.code, s.first_name`,
    [cutWeek, cutLong, on]);

  const backRows = await query<{
    id: number; name: string; enrollment_no: string; centre: string;
    start_date: string; end_date: string; reason: string;
  }>(
    `SELECT s.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
            s.enrollment_no, c.name AS centre, n.start_date, n.end_date, n.reason
       FROM student_absence_notes n
       JOIN students s ON s.id = n.student_id
       JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
       JOIN academic_sessions ses ON ses.id = e.session_id AND ses.is_current
       JOIN centers c ON c.id = s.center_id
      WHERE n.cancelled_at IS NULL AND s.status = 'active'
        -- the note that ends last is the one that counts
        AND n.end_date = (SELECT max(n2.end_date) FROM student_absence_notes n2
                           WHERE n2.student_id = n.student_id AND n2.cancelled_at IS NULL)
        AND n.end_date <= $2
        AND NOT EXISTS (SELECT 1 FROM student_attendance a
                         WHERE a.student_id = s.id AND a.att_date > n.end_date
                           AND a.status IN ${presentSet})
        AND ${live}
      ORDER BY c.code, s.first_name`,
    [cutWeek, cutBack]);

  const seen = new Set<number>();
  const out: InactiveCandidate[] = [];
  for (const r of backRows) {
    seen.add(r.id);
    out.push({
      studentId: r.id, name: r.name, enrollmentNo: r.enrollment_no, centre: r.centre,
      rule: "did-not-return",
      remark: `Did not return after planned absence (${fmtDate(day(r.start_date))} to ${fmtDate(day(r.end_date))}: ${r.reason}). `
        + `Not marked present within ${RETURN_GRACE_DAYS} days of the end date.`,
    });
  }
  for (const r of longRows) {
    if (seen.has(r.id)) continue;
    out.push({
      studentId: r.id, name: r.name, enrollmentNo: r.enrollment_no, centre: r.centre,
      rule: "long-absence",
      remark: `Absent more than ${ABSENT_LIMIT_DAYS} days. `
        + (r.ever ? `Last present on ${fmtDate(day(r.base))}.` : `Never marked present since joining on ${fmtDate(day(r.base))}.`),
    });
  }
  return out;
}

/** The rule only acts once an administrator has switched it on (app_settings). */
export const INACTIVE_SWITCH_KEY = "auto_inactive.enabled";

/** Take today's candidates off the roll. Returns how many. Safe to call often. */
export async function ensureInactiveCheck(on = today()): Promise<number> {
  if (doneFor === on) return 0;
  const sw = await one<{ value: string }>("SELECT value FROM app_settings WHERE key = $1", [INACTIVE_SWITCH_KEY]);
  if (sw?.value !== "1") return 0;
  if (running) return running;
  running = apply(on).finally(() => { running = null; });
  return running;
}

async function apply(on: string): Promise<number> {
  const list = await inactiveCandidates(on);
  let n = 0;
  if (list.length) {
    await tx(async (c) => {
      for (const k of list) {
        const r = await c.query(
          `UPDATE students
              SET status = 'inactive', left_on = $2, left_reason = $3,
                  status_changed_by = NULL, status_changed_at = now(), updated_at = now()
            WHERE id = $1 AND status = 'active'`,
          [k.studentId, on, k.remark]);
        if ((r.rowCount ?? 0) > 0) n++;
      }
    });
    console.log(`auto-inactive: ${n} student${n === 1 ? "" : "s"} taken off the roll`);
  }
  doneFor = on;
  return n;
}
