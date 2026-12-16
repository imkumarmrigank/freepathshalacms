"use server";
import { revalidatePath } from "next/cache";
import { requireRole, canTouchCenter } from "@/lib/auth";
import { tx } from "@/lib/db";
import { humanError } from "@/lib/human-error";

export async function decideRequests(_prev: unknown, form: FormData) {
  const user = await requireRole("center_manager", "admin", "super_admin");
  const ids = [...new Set(form.getAll("request_id").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const verdict = String(form.get("verdict"));
  const note = String(form.get("note") ?? "").trim() || null;
  if (ids.length === 0) return { error: "Tick at least one request first." };
  if (verdict !== "approve" && verdict !== "decline") return { error: "Choose approve or decline." };
  if (verdict === "decline" && !note) return { error: "Say why, so the teacher knows." };

  try {
    const out = await tx(async (c) => {
      const { rows } = await c.query<{
        id: number; enrollment_id: number; student_id: number; session_id: number; center_id: number;
        from_class_level_id: number; to_class_level_id: number; reason: string;
      }>(
        `SELECT id, enrollment_id, student_id, session_id, center_id, from_class_level_id, to_class_level_id, reason
           FROM promotion_requests
          WHERE id = ANY($1::bigint[]) AND status = 'pending' FOR UPDATE`, [ids]);
      if (rows.length !== ids.length) return { error: "Some of these have already been dealt with. Reload the page." };
      if (rows.some((r) => !canTouchCenter(user, Number(r.center_id))))
        return { error: "Some of these children belong to another centre." };

      if (verdict === "approve") {
        for (const r of rows) {
          const moved = await c.query(
            `UPDATE enrollments SET class_level_id = $2
              WHERE id = $1 AND class_level_id = $3 AND status = 'active'
                AND session_id = (SELECT id FROM academic_sessions WHERE is_current LIMIT 1)`,
            [r.enrollment_id, r.to_class_level_id, r.from_class_level_id]);
          if (moved.rowCount !== 1)
            throw new Error("STALE");
          await c.query(
            `INSERT INTO promotion_moves (student_id, enrollment_id, session_id, from_class_level_id,
                to_class_level_id, decision, basis, reason, recommended_by, moved_by)
             VALUES ($1,$2,$3,$4,$5,'promoted','manual',$6,'Teacher request',$7)`,
            [r.student_id, r.enrollment_id, r.session_id, r.from_class_level_id, r.to_class_level_id, r.reason, user.uid]);
        }
      }
      await c.query(
        `UPDATE promotion_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4
          WHERE id = ANY($1::bigint[])`,
        [ids, verdict === "approve" ? "approved" : "declined", user.uid, note]);
      return { n: rows.length };
    });
    if ("error" in out) return out;
    revalidatePath("/promotion");
    revalidatePath("/promotion/requests");
    revalidatePath("/students");
    revalidatePath("/dashboard");
    const who = `${out.n} ${out.n === 1 ? "child" : "children"}`;
    return { ok: verdict === "approve" ? `Approved: ${who} moved to the new class.` : `Declined: ${who} ${out.n === 1 ? "stays" : "stay"} where they are.` };
  } catch (err) {
    if (err instanceof Error && err.message === "STALE")
      return { error: "One of these children has changed class or left since the teacher asked, so nothing was approved. Decline that request and try again." };
    return { error: humanError(err, "Could not save that.") };
  }
}
