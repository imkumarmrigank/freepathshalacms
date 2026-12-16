import "server-only";
import { one, query } from "./db";

export type QueueStudent = { id: number; name: string; recorded: boolean };
export type Queue = {
  id: number; title: string; meeting_date: string; center_id: number; center_name: string;
  students: QueueStudent[];
};

/**
 * The children of one scheduled PTM, in the order the form lists them, each
 * marked as recorded or still to do. "Recorded" means an interaction saved
 * against this PTM.
 */
export async function ptmQueue(meetingId: number, sessionId: number): Promise<Queue | null> {
  const m = await one<{
    id: number; title: string; meeting_date: string; center_id: number; center_name: string;
    class_level_id: number | null;
  }>(
    `SELECT m.id, m.title, m.meeting_date, m.center_id, c.name AS center_name, m.class_level_id
       FROM ptm_meetings m JOIN centers c ON c.id = m.center_id
      WHERE m.id = $1 AND m.status <> 'cancelled'`,
    [meetingId]);
  if (!m) return null;

  const params: unknown[] = [sessionId, m.center_id, meetingId];
  if (m.class_level_id) params.push(m.class_level_id);
  const students = await query<{ id: number; name: string; done: number }>(
    `SELECT s.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
            (SELECT count(*) FROM ptm_interactions i WHERE i.meeting_id = $3 AND i.student_id = s.id) AS done
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.session_id = $1
      WHERE s.status = 'active' AND s.center_id = $2 ${m.class_level_id ? "AND e.class_level_id = $4" : ""}
      ORDER BY s.first_name, s.id`,
    params);
  return { ...m, students: students.map((s) => ({ id: s.id, name: s.name, recorded: Number(s.done) > 0 })) };
}

/**
 * The session whose attendance and results are put in front of the parent: the
 * current one once the child has a test mark in it, and until then the last
 * session they do have marks in, so a PTM early in a new year is not blank.
 */
export async function ptmRecordSession(studentId: number, currentId: number): Promise<number> {
  const r = await one<{ session_id: number }>(
    `SELECT x.session_id
       FROM exam_marks m
       JOIN exams x ON x.id = m.exam_id
       JOIN academic_sessions a ON a.id = x.session_id
      WHERE m.student_id = $1
        AND a.start_date <= (SELECT start_date FROM academic_sessions WHERE id = $2)
      ORDER BY a.start_date DESC LIMIT 1`,
    [studentId, currentId]);
  return r ? r.session_id : currentId;
}

/** The next child still to do after this one, going round to the top; null when none is left. */
export function nextInQueue(students: QueueStudent[], after: number | null): QueueStudent | null {
  const at = students.findIndex((s) => s.id === after);
  const round = [...students.slice(at + 1), ...students.slice(0, at + 1)];
  return round.find((s) => !s.recorded && s.id !== after) ?? null;
}
