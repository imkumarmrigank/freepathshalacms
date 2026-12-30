import "server-only";
import { one } from "./db";
import { partnerSubject, usesNewMarking } from "./exam-meta";

/**
 * The other half of a paper: for Hindi (Written) in a test, Hindi (Oral) in the
 * same test, centre, class and session, and the other way round.
 */
export async function partnerOf(examId: number) {
  const exam = await one<{
    subject: string; session_id: number; center_id: number; class_level_id: number;
    exam_type: string; label: string; exam_date: string;
  }>(
    `SELECT subject, session_id, center_id, class_level_id, exam_type,
            COALESCE(term_label, title) AS label, exam_date FROM exams WHERE id = $1`, [examId]);
  const other = exam && partnerSubject(exam.subject);
  // tests before January 2027 are entered and reported as they always were
  if (!exam || !other || !usesNewMarking(exam.exam_date)) return null;
  return one<{ id: number; subject: string; max_marks: string; pass_marks: string | null; status: string }>(
    `SELECT id, subject, max_marks, pass_marks, status FROM exams
      WHERE id <> $1 AND session_id = $2 AND center_id = $3 AND class_level_id = $4
        AND exam_type = $5 AND COALESCE(term_label, title) = $6 AND lower(subject) = lower($7)
      ORDER BY id LIMIT 1`,
    [examId, exam.session_id, exam.center_id, exam.class_level_id, exam.exam_type,
     exam.label, other]);
}
