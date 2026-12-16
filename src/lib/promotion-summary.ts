import "server-only";
import { query, tx } from "./db";
import { decideFor, resultsForSession } from "./promotion";

import { BASIS_LABEL, OUTCOME_LABEL, RECORDED_LABEL, type Basis, type Outcome } from "./promotion-labels";

export { BASIS_LABEL, OUTCOME_LABEL, RECORDED_LABEL, type Basis, type Outcome };

export type SummaryRow = {
  studentId: number; student: string; enrollmentNo: string;
  centerId: number; center: string; classId: number | null; fromClass: string; toClass: string | null;
  section: string | null; outcome: Outcome; basis: Basis;
  obtained: number | null; passMark: number | null;
  /** recorded promotions only */
  movedOn: string | null; movedBy: string | null; reason: string | null;
  /** the class teacher's (or manager's) remark on whether the child should move up */
  remark: string | null; remarkBy: string | null;
};

export type SummaryFilter = {
  sessionId: number;
  view: "preview" | "recorded";
  centerId?: number | null; classId?: number | null; section?: string | null;
  outcome?: string | null; basis?: string | null; q?: string | null;
  /** recorded view only, YYYY-MM-DD */
  from?: string | null; to?: string | null;
};

/**
 * What the year-end run would do to every active child, worked out by the very
 * functions the run itself uses, so the two cannot disagree. Reads only.
 */
async function previewRows(sessionId: number): Promise<SummaryRow[]> {
  const [children, classes, verdicts] = await Promise.all([
    query<{
      student_id: number; student: string; enrollment_no: string; center_id: number; center: string;
      class_id: number; class_name: string; sequence: number; section: string | null; decision: string;
      remark: string | null; remark_by: string | null; target_id: number | null; marked_at: string | null;
    }>(
      `SELECT s.id AS student_id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student,
              s.enrollment_no, e.center_id, c.name AS center,
              e.class_level_id AS class_id, cl.name AS class_name, cl.sequence, e.section,
              e.promotion_decision AS decision, e.promote_to_class_id AS target_id, e.promotion_marked_at AS marked_at, e.promotion_remarks AS remark,
              (SELECT u.name FROM users u WHERE u.id = e.promotion_marked_by) AS remark_by
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         JOIN centers c ON c.id = e.center_id
         JOIN class_levels cl ON cl.id = e.class_level_id
        WHERE e.session_id = $1 AND e.status = 'active' AND s.status = 'active'
        ORDER BY c.code, cl.sequence, s.first_name`,
      [sessionId]),
    query<{ id: number; name: string; sequence: number }>(
      "SELECT id, name, sequence FROM class_levels WHERE is_active ORDER BY sequence"),
    tx((c) => resultsForSession(c, sessionId, null)),
  ]);

  return children.map((k) => {
    const v = verdicts.get(k.student_id);
    const { move, basis } = decideFor(k.decision, Boolean(k.marked_at));
    const next = move === "retain" ? { name: k.class_name }
      : move === "promote"
        ? (k.target_id ? classes.find((cl) => Number(cl.id) === Number(k.target_id) && cl.sequence > k.sequence) : undefined)
          ?? classes.find((cl) => cl.sequence > k.sequence) ?? null
      : null;
    const outcome: Outcome = move === "hold" ? "hold" : !next ? "graduate" : move;
    return {
      studentId: k.student_id, student: k.student, enrollmentNo: k.enrollment_no,
      centerId: k.center_id, center: k.center, classId: k.class_id, fromClass: k.class_name,
      toClass: next?.name ?? null, section: k.section, outcome, basis,
      obtained: v ? v.obtained : null, passMark: v ? Math.round(v.passMark * 10) / 10 : null,
      movedOn: null, movedBy: null, reason: null, remark: k.remark, remarkBy: k.remark_by,
    };
  });
}

/** What has actually been recorded as done, by the year-end run or by hand. */
async function recordedRows(sessionId: number): Promise<SummaryRow[]> {
  const rows = await query<{
    student_id: number; student: string; enrollment_no: string; center_id: number; center: string;
    class_id: number | null; from_class: string | null; to_class: string | null; section: string | null;
    decision: string; basis: string; moved_on: string; moved_by: string | null; reason: string | null;
    recommended_by: string | null; remark: string | null; remark_by: string | null;
  }>(
    `SELECT s.id AS student_id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student,
            s.enrollment_no, c.id AS center_id, c.name AS center,
            m.from_class_level_id AS class_id, f.name AS from_class, t.name AS to_class, e.section,
            m.decision, m.basis, m.moved_on::text AS moved_on, u.name AS moved_by, m.reason,
            m.recommended_by, e.promotion_remarks AS remark,
            (SELECT u2.name FROM users u2 WHERE u2.id = e.promotion_marked_by) AS remark_by
       FROM promotion_moves m
       JOIN students s ON s.id = m.student_id
       LEFT JOIN enrollments e ON e.id = m.enrollment_id
       JOIN centers c ON c.id = COALESCE(e.center_id, s.center_id)
       LEFT JOIN class_levels f ON f.id = m.from_class_level_id
       LEFT JOIN class_levels t ON t.id = m.to_class_level_id
       LEFT JOIN users u ON u.id = m.moved_by
      WHERE m.session_id = $1
      ORDER BY c.code, f.sequence, s.first_name`,
    [sessionId]);
  const as: Record<string, Outcome> = { promoted: "promote", retained: "retain", graduated: "graduate" };
  return rows.map((r) => ({
    studentId: r.student_id, student: r.student, enrollmentNo: r.enrollment_no,
    centerId: r.center_id, center: r.center, classId: r.class_id, fromClass: r.from_class ?? "—",
    toClass: r.to_class, section: r.section, outcome: as[r.decision] ?? "promote",
    basis: r.basis as Basis, obtained: null, passMark: null,
    movedOn: String(r.moved_on).slice(0, 10), movedBy: r.moved_by,
    reason: [r.recommended_by, r.reason].filter(Boolean).join(": ") || null,
    remark: r.remark, remarkBy: r.remark_by,
  }));
}

export async function promotionRows(f: SummaryFilter): Promise<SummaryRow[]> {
  const all = f.view === "recorded" ? await recordedRows(f.sessionId) : await previewRows(f.sessionId);
  const needle = (f.q ?? "").trim().toLowerCase();
  return all.filter((r) =>
    (!f.centerId || r.centerId === f.centerId)
    && (!f.classId || Number(r.classId) === f.classId)
    && (!f.section || r.section === f.section)
    && (!f.outcome || r.outcome === f.outcome)
    && (!f.basis || r.basis === f.basis)
    && (f.view !== "recorded" || !f.from || (r.movedOn ?? "") >= f.from)
    && (f.view !== "recorded" || !f.to || (r.movedOn ?? "") <= f.to)
    && (!needle || `${r.student} ${r.enrollmentNo}`.toLowerCase().includes(needle)));
}

export type CentreCount = {
  centerId: number; center: string; total: number;
  promote: number; retain: number; graduate: number; hold: number; noMarks: number;
};

export function byCentre(rows: SummaryRow[]): CentreCount[] {
  const map = new Map<number, CentreCount>();
  for (const r of rows) {
    let c = map.get(r.centerId);
    if (!c) {
      c = { centerId: r.centerId, center: r.center, total: 0,
            promote: 0, retain: 0, graduate: 0, hold: 0, noMarks: 0 };
      map.set(r.centerId, c);
    }
    c.total++; c[r.outcome]++;
    if (r.basis === "no_result" || r.basis === "unmarked") c.noMarks++;
  }
  return [...map.values()];
}

/** The filters as they arrive in an address, shared by the page and the download. */
export function readFilter(p: Record<string, string | undefined>, fallbackSession: number): SummaryFilter {
  const day = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : null);
  return {
    sessionId: Number(p.session) || fallbackSession,
    view: p.view === "recorded" ? "recorded" : "preview",
    centerId: Number(p.center) || null,
    classId: Number(p.class) || null,
    section: p.section === "M" || p.section === "E" ? p.section : null,
    outcome: p.outcome && p.outcome in OUTCOME_LABEL ? p.outcome : null,
    basis: p.basis && p.basis in BASIS_LABEL ? p.basis : null,
    q: (p.q ?? "").trim() || null,
    from: day(p.from), to: day(p.to),
  };
}
