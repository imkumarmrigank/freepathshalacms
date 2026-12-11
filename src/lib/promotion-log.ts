import "server-only";
import { query } from "./db";
import { ROLE_LABEL, type Role } from "./roles";
import { fmtDate } from "./format";

export type LogRow = {
  key: string;
  /** YYYY-MM-DD, newest first */
  date: string;
  session: string; sessionId: number;
  studentId: number; student: string; enrollmentNo: string;
  centerId: number; center: string;
  classId: number | null; fromClass: string; toClass: string | null;
  what: "promoted" | "retained" | "graduated" | "hold" | "to_promote" | "to_retain";
  /** moved = the child has actually been moved; decided = a decision is recorded and waits for the year-end run */
  status: "moved" | "decided";
  by: string | null; byRole: string | null; byGroup: "teacher" | "office" | "other";
  decidedOn: string | null;
  remark: string | null;
};

export type LogFilter = {
  sessionId: number | null; centerId: number | null; classId: number | null;
  status: string; by: string; q: string;
};

const group = (role: string | null): LogRow["byGroup"] =>
  role === "teacher" || role === "backup_teacher" || role === "center_manager" ? "teacher"
    : role === "admin" || role === "super_admin" ? "office" : "other";
const label = (role: string | null) => (role ? ROLE_LABEL[role as Role] ?? role : null);
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : "");

/**
 * Everything done about promotion, in one list: children who have actually been
 * moved (by the year-end run, or by hand), and the decisions teachers and the
 * office have recorded that are waiting for the run. Newest first.
 */
export async function promotionLog(f: LogFilter): Promise<LogRow[]> {
  const params: unknown[] = [];
  const where = (col: { session: string; center: string; cls: string }) => {
    const parts: string[] = [];
    if (f.sessionId) { params.push(f.sessionId); parts.push(`${col.session} = $${params.length}`); }
    if (f.centerId) { params.push(f.centerId); parts.push(`${col.center} = $${params.length}`); }
    if (f.classId) { params.push(f.classId); parts.push(`${col.cls} = $${params.length}`); }
    return parts.length ? ` AND ${parts.join(" AND ")}` : "";
  };

  // A) the moves that have happened
  const moved = f.status === "decided" ? [] : await query<{
    id: number; session_id: number; session: string; student_id: number; student: string;
    enrollment_no: string; center_id: number; center: string; class_id: number | null;
    from_class: string | null; to_class: string | null; decision: string; moved_on: string;
    moved_by: string | null; moved_role: string | null; remark: string | null;
    decided_by: string | null; decided_role: string | null; decided_on: string | null;
  }>(
    `SELECT m.id, m.session_id, a.name AS session, s.id AS student_id,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student, s.enrollment_no,
            c.id AS center_id, c.name AS center, m.from_class_level_id AS class_id,
            fc.name AS from_class, tc.name AS to_class, m.decision, m.moved_on::text AS moved_on,
            u.name AS moved_by, u.role AS moved_role, e.promotion_remarks AS remark,
            d.name AS decided_by, d.role AS decided_role, e.promotion_marked_at AS decided_on
       FROM promotion_moves m
       JOIN students s ON s.id = m.student_id
       JOIN academic_sessions a ON a.id = m.session_id
       LEFT JOIN enrollments e ON e.id = m.enrollment_id
       JOIN centers c ON c.id = COALESCE(e.center_id, s.center_id)
       LEFT JOIN class_levels fc ON fc.id = m.from_class_level_id
       LEFT JOIN class_levels tc ON tc.id = m.to_class_level_id
       LEFT JOIN users u ON u.id = m.moved_by
       LEFT JOIN users d ON d.id = e.promotion_marked_by
      WHERE 1 = 1${where({ session: "m.session_id", center: "c.id", cls: "m.from_class_level_id" })}
      ORDER BY m.moved_on DESC, m.id DESC LIMIT 2000`,
    params.slice());

  // B) decisions recorded but not yet carried out
  params.length = 0;
  const decided = f.status === "moved" ? [] : await query<{
    id: number; session_id: number; session: string; student_id: number; student: string;
    enrollment_no: string; center_id: number; center: string; class_id: number;
    from_class: string; to_class: string | null; decision: string; remark: string | null;
    decided_by: string | null; decided_role: string | null; decided_on: string | null;
  }>(
    `SELECT e.id, e.session_id, a.name AS session, s.id AS student_id,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student, s.enrollment_no,
            c.id AS center_id, c.name AS center, e.class_level_id AS class_id, fc.name AS from_class,
            tc.name AS to_class, e.promotion_decision AS decision, e.promotion_remarks AS remark,
            d.name AS decided_by, d.role AS decided_role, e.promotion_marked_at AS decided_on
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       JOIN academic_sessions a ON a.id = e.session_id
       JOIN centers c ON c.id = e.center_id
       JOIN class_levels fc ON fc.id = e.class_level_id
       LEFT JOIN class_levels tc ON tc.id = e.promote_to_class_id
       LEFT JOIN users d ON d.id = e.promotion_marked_by
      WHERE e.promotion_marked_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM promotion_moves m WHERE m.enrollment_id = e.id)
        ${where({ session: "e.session_id", center: "e.center_id", cls: "e.class_level_id" })}
      ORDER BY e.promotion_marked_at DESC LIMIT 2000`,
    params.slice());

  const out: LogRow[] = [];
  for (const r of moved) {
    // who did it: the person who moved the child, and — when a teacher had made a decision first — that teacher
    out.push({
      key: `m${r.id}`, date: day(r.moved_on), session: r.session, sessionId: Number(r.session_id),
      studentId: Number(r.student_id), student: r.student, enrollmentNo: r.enrollment_no,
      centerId: Number(r.center_id), center: r.center, classId: r.class_id === null ? null : Number(r.class_id),
      fromClass: r.from_class ?? "—", toClass: r.to_class,
      what: r.decision === "retained" ? "retained" : r.decision === "graduated" ? "graduated" : "promoted",
      status: "moved", by: r.moved_by, byRole: label(r.moved_role), byGroup: group(r.moved_role),
      decidedOn: r.decided_by ? `${r.decided_by} (${label(r.decided_role) ?? ""}), ${fmtDate(day(r.decided_on))}` : null,
      remark: r.remark,
    });
  }
  for (const r of decided) {
    out.push({
      key: `d${r.id}`, date: day(r.decided_on), session: r.session, sessionId: Number(r.session_id),
      studentId: Number(r.student_id), student: r.student, enrollmentNo: r.enrollment_no,
      centerId: Number(r.center_id), center: r.center, classId: Number(r.class_id),
      fromClass: r.from_class, toClass: r.decision === "promote" ? r.to_class : r.decision === "retain" ? r.from_class : null,
      what: r.decision === "hold" ? "hold" : r.decision === "retain" ? "to_retain" : "to_promote",
      status: "decided", by: r.decided_by, byRole: label(r.decided_role), byGroup: group(r.decided_role),
      decidedOn: null, remark: r.remark,
    });
  }
  const needle = f.q.trim().toLowerCase();
  return out
    .filter((r) => (f.by === "" || r.byGroup === f.by)
      && (!needle || `${r.student} ${r.enrollmentNo}`.toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date));
}
