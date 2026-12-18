import "server-only";
import { revalidatePath } from "next/cache";
import { query, one, tx } from "./db";

/**
 * Files a "move up now" request for each enrolment. Nobody changes class here:
 * that happens when a manager approves. The caller has already checked that
 * these are active children of the current session whom this person may speak for.
 */
export async function fileRequests(
  userId: number, sessionId: number,
  rows: { id: number; center_id: number; class_level_id: number; sequence: number }[],
  targetId: number, reason: string | null,
) {
  if (!reason) return { error: "Say why this child should move up now. The manager reads it before approving." };
  const t = await one<{ sequence: number; name: string }>(
    "SELECT sequence, name FROM class_levels WHERE id = $1 AND is_active", [targetId]);
  if (!t) return { error: "Choose the class they should move to." };
  if (rows.some((r) => Number(t.sequence) <= Number(r.sequence)))
    return { error: "Choose a class above the one these children are in." };
  for (const centerId of new Set(rows.map((r) => Number(r.center_id)))) {
    const has = await one<{ id: number }>(
      `SELECT id FROM teacher_classes WHERE session_id = $1 AND class_level_id = $2
          AND (center_id = $3 OR user_id IN (SELECT user_id FROM user_centers WHERE center_id = $3)) LIMIT 1`,
      [sessionId, targetId, centerId]);
    if (!has) return { error: `${t.name} has no teacher allotted at this centre. Ask your centre manager to allot the class first.` };
  }
  const ids = rows.map((r) => Number(r.id));
  const result = await tx(async (c) => {
    // lock the children's rows, so two taps cannot file the same request twice
    await c.query("SELECT id FROM enrollments WHERE id = ANY($1::bigint[]) FOR UPDATE", [ids]);
    const { rows: open } = await c.query(
      "SELECT id FROM promotion_requests WHERE status = 'pending' AND enrollment_id = ANY($1::bigint[])", [ids]);
    if (open.length > 0) return open.length;
    for (const id of ids)
      await c.query(
        `INSERT INTO promotion_requests
           (enrollment_id, student_id, session_id, center_id, from_class_level_id, to_class_level_id, reason, requested_by)
         SELECT id, student_id, session_id, center_id, class_level_id, $2, $3, $4 FROM enrollments WHERE id = $1`,
        [id, targetId, reason, userId]);
    return 0;
  });
  if (result > 0)
    return { error: `${result} of these children already have a request waiting for the manager. Untick them and try again.` };
  revalidatePath("/promotion");
  revalidatePath("/promotion/requests");
  revalidatePath("/dashboard");
  return { ok: `Sent to the manager: ${ids.length} ${ids.length === 1 ? "child" : "children"} to move up to ${t.name}. They stay in their class until it is approved.` };
}

export type RequestRow = {
  id: number; student_id: number; student: string; enrollment_no: string; center: string;
  from_class: string; to_class: string; reason: string; status: string;
  requested_by: string | null; requested_at: string; decided_by: string | null; note: string | null;
};

/** centers: null means every centre. */
export function listRequests(centers: number[] | null, pending: boolean) {
  return query<RequestRow>(
    `SELECT r.id, s.id AS student_id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS student,
            s.enrollment_no, ce.name AS center, f.name AS from_class, t.name AS to_class,
            r.reason, r.status, u.name AS requested_by, r.requested_at, d.name AS decided_by, r.decision_note AS note
       FROM promotion_requests r
       JOIN students s ON s.id = r.student_id
       JOIN centers ce ON ce.id = r.center_id
       JOIN class_levels f ON f.id = r.from_class_level_id
       JOIN class_levels t ON t.id = r.to_class_level_id
       LEFT JOIN users u ON u.id = r.requested_by
       LEFT JOIN users d ON d.id = r.decided_by
      WHERE r.status ${pending ? "=" : "<>"} 'pending'
        ${centers === null ? "" : "AND r.center_id = ANY($1::bigint[])"}
      ORDER BY ${pending ? "r.requested_at" : "r.decided_at DESC"} LIMIT ${pending ? 500 : 50}`,
    centers === null ? [] : [centers]);
}
