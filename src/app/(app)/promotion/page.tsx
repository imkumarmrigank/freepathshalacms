import { redirect } from "next/navigation";
import { requireUser, allowedCenterIds, effectiveTeacherIds } from "@/lib/auth";
import { query, tx } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { resultsForSession } from "@/lib/promotion";
import { isTeaching } from "@/lib/roles";
import { Alert, Card, Empty, PageHeader } from "@/components/ui";
import BulkPromote, { type PromoteRow } from "./BulkPromote";

export const metadata = { title: "Promote my class · Pehchaan" };

type Opt = { center_id: number; class_level_id: number; center: string; class_name: string; n: number };

/**
 * One class at a time: every child on the roll, with how the year went, and a
 * way to give the same decision to as many of them as are ticked.
 */
export default async function PromotionPage({
  searchParams,
}: { searchParams: Promise<{ c?: string }> }) {
  const user = await requireUser();
  if (user.role === "mentor" || user.role === "auditor"
    || !(isTeaching(user.role) || user.role === "center_manager"
      || user.role === "admin" || user.role === "super_admin"))
    redirect("/dashboard?denied=1");
  const sp = await searchParams;
  const session = await currentSession();
  if (!session) return <Alert kind="warn">No academic session is running.</Alert>;

  // the classes this person may speak for
  const centers = allowedCenterIds(user);
  const params: unknown[] = [session.id];
  let scope = "";
  if (isTeaching(user.role)) {
    params.push(effectiveTeacherIds(user));
    const mine = params.length;
    let here = "tc.center_id = e.center_id";
    // allotted centres: their classes apply at whichever one they are working at
    if (user.extraCenterIds.length > 0) {
      params.push(user.centerId);
      here = `e.center_id = $${params.length}`;
    }
    scope = `AND EXISTS (SELECT 1 FROM teacher_classes tc
                          WHERE tc.user_id = ANY($${mine}::bigint[]) AND tc.session_id = e.session_id
                            AND tc.class_level_id = e.class_level_id AND ${here})`;
  } else if (centers !== null) {
    params.push(centers);
    scope = `AND e.center_id = ANY($${params.length}::bigint[])`;
  }
  const opts = await query<Opt>(
    `SELECT e.center_id, e.class_level_id, c.name AS center, cl.name AS class_name, count(*) AS n
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       JOIN centers c ON c.id = e.center_id
       JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE e.session_id = $1 AND e.status = 'active' AND s.status = 'active' ${scope}
      GROUP BY e.center_id, e.class_level_id, c.name, cl.name, cl.sequence, c.code
      ORDER BY c.code, cl.sequence`,
    params);

  if (opts.length === 0)
    return (
      <>
        <PageHeader title="Promote my class" subtitle={`Session ${session.name}`} />
        <Card><Empty title="No class to show"
          hint={isTeaching(user.role)
            ? "You have not been allotted a class this session. Ask your centre manager."
            : "There are no active students in your centres this session."} /></Card>
      </>
    );

  const pick = opts.find((o) => `${o.center_id}-${o.class_level_id}` === sp.c) ?? opts[0];
  const [kids, verdicts, next] = await Promise.all([
    query<{
      enrollment_id: number; student_id: number; student: string; enrollment_no: string;
      section: string | null; decision: string; marked_at: string | null; remark: string | null; remark_by: string | null;
      target_name: string | null; moved_to: string | null; waiting_for: string | null; declined: string | null;
    }>(
      `SELECT e.id AS enrollment_id, s.id AS student_id,
              trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student, s.enrollment_no,
              e.section, e.promotion_decision AS decision, e.promotion_marked_at AS marked_at, e.promotion_remarks AS remark,
              (SELECT u.name FROM users u WHERE u.id = e.promotion_marked_by) AS remark_by,
              (SELECT t.name FROM class_levels t WHERE t.id = e.promote_to_class_id) AS target_name,
              (SELECT t2.name FROM promotion_moves m JOIN class_levels t2 ON t2.id = m.to_class_level_id
                WHERE m.enrollment_id = e.id
                  AND EXISTS (SELECT 1 FROM enrollments nx JOIN academic_sessions ns ON ns.id = nx.session_id
                               WHERE nx.student_id = e.student_id
                                 AND ns.sequence > (SELECT sequence FROM academic_sessions WHERE id = $1))
                LIMIT 1) AS moved_to,
              (SELECT t3.name FROM promotion_requests r JOIN class_levels t3 ON t3.id = r.to_class_level_id
                WHERE r.enrollment_id = e.id AND r.status = 'pending' LIMIT 1) AS waiting_for,
              (SELECT r.decision_note FROM promotion_requests r
                WHERE r.enrollment_id = e.id AND r.status = 'declined'
                  AND NOT EXISTS (SELECT 1 FROM promotion_requests r2 WHERE r2.enrollment_id = e.id AND r2.id > r.id)
                LIMIT 1) AS declined
         FROM enrollments e JOIN students s ON s.id = e.student_id
        WHERE e.session_id = $1 AND e.center_id = $2 AND e.class_level_id = $3
          AND e.status = 'active' AND s.status = 'active'
        ORDER BY e.section, s.first_name, s.last_name`,
      [session.id, pick.center_id, pick.class_level_id]),
    tx((c) => resultsForSession(c, session.id, pick.center_id)),
    query<{ id: number; name: string; allotted: number; allotted_now: number }>(
      `SELECT cl.id, cl.name,
              EXISTS (SELECT 1 FROM teacher_classes tc
                       WHERE tc.class_level_id = cl.id AND (tc.center_id = $2 OR tc.user_id IN (SELECT user_id FROM user_centers WHERE center_id = $2))
                         AND tc.session_id = (SELECT n.id FROM academic_sessions n
                               WHERE n.sequence > (SELECT sequence FROM academic_sessions WHERE id = $3)
                               ORDER BY n.sequence LIMIT 1)) AS allotted,
              EXISTS (SELECT 1 FROM teacher_classes tn
                       WHERE tn.class_level_id = cl.id AND (tn.center_id = $2 OR tn.user_id IN (SELECT user_id FROM user_centers WHERE center_id = $2)) AND tn.session_id = $3) AS allotted_now
         FROM class_levels cl
        WHERE cl.is_active AND cl.sequence > (SELECT sequence FROM class_levels WHERE id = $1)
        ORDER BY cl.sequence`, [pick.class_level_id, pick.center_id, session.id]),
  ]);

  const later = await query<{ id: number }>(
    "SELECT id FROM academic_sessions WHERE sequence > (SELECT sequence FROM academic_sessions WHERE id = $1) LIMIT 1",
    [session.id]);

  const rows: PromoteRow[] = kids.map((k) => {
    const v = verdicts.get(k.student_id);
    const has = v && v.papers > 0 && v.max > 0;
    return {
      enrollmentId: Number(k.enrollment_id), studentId: Number(k.student_id),
      name: k.student, enrollmentNo: k.enrollment_no, section: k.section,
      decision: k.marked_at ? k.decision : "auto", targetName: k.target_name, movedTo: k.moved_to, waitingFor: k.waiting_for, declined: k.declined,
      remark: k.remark, remarkBy: k.remark_by,
      yearPct: has ? Math.round((v!.obtained / v!.max) * 1000) / 10 : null,
      passed: has ? v!.passed : null,
    };
  });

  return (
    <>
      <PageHeader title="Promote my class"
        subtitle={`Session ${session.name} · tick the children, choose what happens to them, save once`} />
      <BulkPromote
        key={`${pick.center_id}-${pick.class_level_id}`}
        rows={rows}
        targets={next.map((c) => ({ id: Number(c.id), name: c.name, allotted: Boolean(Number(c.allotted)), allottedNow: Boolean(Number(c.allotted_now)) }))}
        hasNextSession={later.length > 0}
        className={`${pick.class_name} · ${pick.center}`}
        options={opts.map((o) => ({
          value: `${o.center_id}-${o.class_level_id}`,
          label: `${o.center} · ${o.class_name} (${o.n})`,
        }))}
        selected={`${pick.center_id}-${pick.class_level_id}`}
      />
    </>
  );
}
