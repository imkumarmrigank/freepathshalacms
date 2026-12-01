import "server-only";
import { query } from "./db";
import { recoveries } from "./recovered";

export type RecoveredRow = {
  id: number; student: string; enrollment_no: string; father_name: string | null;
  phone: string | null; center_id: number; center_name: string; class_name: string | null;
  recovered_on: string | null; was: string | null;
  left_reason: string | null; note: string | null; by_name: string | null;
};

export type RecoveredFilter = {
  /** YYYY-MM-DD, both ends included; null = no limit on that side */
  from?: string | null; to?: string | null;
  centerId?: number | null; classId?: number | null;
  /** what they had been; "unrecorded" = returned before that was kept */
  was?: string | null;
  q?: string | null;
};

export const WAS_OPTIONS = [
  { value: "suspended", label: "Suspended" },
  { value: "dropped", label: "Dropped out" },
  { value: "inactive", label: "Inactive" },
  { value: "graduated", label: "Passed out" },
  { value: "unrecorded", label: "Not recorded" },
] as const;

export const wasLabel = (v: string | null) =>
  WAS_OPTIONS.find((o) => o.value === (v ?? "unrecorded"))?.label ?? v ?? "";

/**
 * The recovered children, one row each, newest return first. Who counts is
 * decided by recoveries(), the same rule as the badge, so the page, the report
 * and the badges always agree.
 */
export async function listRecovered(f: RecoveredFilter = {}): Promise<RecoveredRow[]> {
  const index = await recoveries();
  const ids = Object.keys(index.byId).map(Number);
  if (ids.length === 0) return [];

  const [students, log] = await Promise.all([
    query<Omit<RecoveredRow, "recovered_on" | "was" | "left_reason" | "note" | "by_name"> & {
      class_id: number | null; admission_no: string | null;
    }>(
      `SELECT s.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student,
              s.enrollment_no, s.admission_no, s.father_name, s.primary_phone AS phone,
              s.center_id, c.name AS center_name,
              e.class_level_id AS class_id, cl.name AS class_name
         FROM students s
         JOIN centers c ON c.id = s.center_id
         LEFT JOIN enrollments e ON e.student_id = s.id
           AND e.id = (SELECT max(e2.id) FROM enrollments e2 WHERE e2.student_id = s.id)
         LEFT JOIN class_levels cl ON cl.id = e.class_level_id
        WHERE s.id = ANY($1::bigint[])`,
      [ids]),
    query<{ student_id: number; left_reason: string | null; note: string | null; by_name: string | null }>(
      `SELECT r.student_id, r.left_reason, r.note, u.name AS by_name
         FROM student_reactivations r
         LEFT JOIN users u ON u.id = r.reactivated_by
        ORDER BY r.reactivated_on, r.id`),
  ]);

  // oldest first, so the latest return is the one kept
  const latest = new Map(log.map((l) => [Number(l.student_id), l]));
  const needle = (f.q ?? "").trim().toLowerCase();

  return students
    .filter((s) => {
      const r = index.byId[String(s.id)];
      if (f.centerId && Number(s.center_id) !== f.centerId) return false;
      if (f.classId && Number(s.class_id) !== f.classId) return false;
      if (f.was && (r.from ?? "unrecorded") !== f.was) return false;
      if (f.from && (!r.on || r.on < f.from)) return false;
      if (f.to && (!r.on || r.on > f.to)) return false;
      return !needle || [s.student, s.enrollment_no, s.admission_no, s.father_name, s.phone]
        .some((v) => String(v ?? "").toLowerCase().includes(needle));
    })
    .map((s) => {
      const r = index.byId[String(s.id)];
      const l = latest.get(Number(s.id));
      return {
        id: s.id, student: s.student, enrollment_no: s.enrollment_no, father_name: s.father_name,
        phone: s.phone, center_id: s.center_id, center_name: s.center_name, class_name: s.class_name,
        recovered_on: r.on, was: r.from,
        left_reason: l?.left_reason ?? null, note: l?.note ?? null, by_name: l?.by_name ?? null,
      };
    })
    .sort((a, b) => (b.recovered_on ?? "").localeCompare(a.recovered_on ?? "")
      || a.student.localeCompare(b.student));
}
