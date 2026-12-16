"use server";
import { forgetCurrentSession } from "@/lib/queries";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { tx } from "@/lib/db";
import { decideFor } from "@/lib/promotion";
import { humanError } from "@/lib/human-error";

export type PromotionResult = {
  error?: string;
  ok?: string;
  promoted?: number;
  retained?: number;
  graduated?: number;
  skipped?: number;
  /** how many stayed in the same class because nobody had marked them */
  unmarked?: number;
};

/**
 * Rolls every active enrolment of `from_session` forward into `to_session`.
 *
 * Only a person moves a child up: a child marked Promote goes up, and a child
 * nobody has marked stays in the same class, whatever their marks (or lack of
 * them). Retain and hold stand as set.
 *
 *  · promote  -> the class the teacher chose, else the next class by sequence
 *  · retain   -> same class again
 *  · hold     -> left out of the run entirely
 *  · no next class (terminal) -> the student graduates and leaves the roll
 *
 * A student who already has an enrolment in the target session is skipped (or, when a
 * teacher already promoted them, simply closed out), so the run is safe to repeat
 * and safe to run per-centre.
 */
export async function runPromotion(_prev: unknown, form: FormData): Promise<PromotionResult> {
  const user = await requireRole("super_admin");
  const fromId = Number(form.get("from_session_id"));
  const toId = Number(form.get("to_session_id"));
  const centerId = form.get("center_id") ? Number(form.get("center_id")) : null;
  const makeCurrent = form.get("make_current") === "on";
  const confirm = String(form.get("confirm") ?? "");

  if (!fromId || !toId) return { error: "Pick both sessions." };
  if (fromId === toId) return { error: "The two sessions must be different." };
  if (confirm !== "PROMOTE") return { error: 'Type PROMOTE in the confirmation box to run this.' };

  try {
    const result = await tx(async (c) => {
      const { rows: sessions } = await c.query<{ id: number; name: string; sequence: number }>(
        "SELECT id, name, sequence FROM academic_sessions WHERE id = ANY($1::bigint[])",
        [[fromId, toId]],
      );
      const from = sessions.find((s) => s.id === fromId);
      const to = sessions.find((s) => s.id === toId);
      if (!from || !to) throw new Error("Session not found.");
      if (to.sequence <= from.sequence)
        throw new Error(`${to.name} does not come after ${from.name}.`);

      const { rows: enrollments } = await c.query<{
        id: number; student_id: number; class_level_id: number; center_id: number;
        section: string | null; promotion_decision: string; class_sequence: number;
        promote_to_class_id: number | null; promotion_marked_at: string | null;
      }>(
        `SELECT e.id, e.student_id, e.class_level_id, e.center_id, e.section,
                e.promotion_decision, e.promotion_marked_at, e.promote_to_class_id, cl.sequence AS class_sequence
           FROM enrollments e
           JOIN class_levels cl ON cl.id = e.class_level_id
           JOIN students s ON s.id = e.student_id
          WHERE e.session_id = $1 AND e.status = 'active' AND s.status = 'active'
            ${centerId ? "AND e.center_id = $2" : ""}
          ORDER BY cl.sequence`,
        centerId ? [fromId, centerId] : [fromId],
      );

      const { rows: classes } = await c.query<{ id: number; sequence: number }>(
        "SELECT id, sequence FROM class_levels WHERE is_active ORDER BY sequence",
      );

      const { rows: runRow } = await c.query<{ id: number }>(
        `INSERT INTO promotion_runs
           (from_session_id, to_session_id, session_id, kind, center_id, run_by)
         VALUES ($1,$2,$1,'session',$3,$4) RETURNING id`,
        [fromId, toId, centerId, user.uid],
      );
      const runId = runRow[0].id;

      let promoted = 0, retained = 0, graduated = 0, skipped = 0, unmarked = 0, alreadyMoved = 0;

      for (const e of enrollments) {
        const decided = decideFor(e.promotion_decision, Boolean(e.promotion_marked_at));
        const move = decided.move;
        // promotion_moves only knows result / manual / no_result, so the reason carries the detail
        const basis = "manual";
        const reason = decided.basis === "unmarked" ? "Not marked by a teacher: stays in the same class" : null;
        if (move === "hold") { skipped++; continue; }

        // the class the teacher chose, if they chose one and it is above this one;
        // otherwise the next class in the ladder
        const chosen = e.promote_to_class_id
          ? classes.find((cl) => Number(cl.id) === Number(e.promote_to_class_id) && cl.sequence > e.class_sequence)
          : undefined;
        const nextClass = move === "retain"
          ? { id: e.class_level_id }
          : chosen ?? classes.find((cl) => cl.sequence > e.class_sequence);

        if (!nextClass) {
          // Highest class in the ladder — the student completes the programme.
          await c.query("UPDATE students SET status = 'graduated', updated_at = now() WHERE id = $1",
            [e.student_id]);
          await c.query("UPDATE enrollments SET status = 'graduated' WHERE id = $1", [e.id]);
          await c.query(
            `INSERT INTO promotion_moves (run_id, student_id, enrollment_id, session_id,
                from_class_level_id, to_class_level_id, decision, basis, moved_by)
             VALUES ($1,$2,$3,$4,$5,NULL,'graduated',$6,$7)`,
            [runId, e.student_id, e.id, fromId, e.class_level_id, basis, user.uid]);
          graduated++;
          continue;
        }

        const ins = await c.query(
          `INSERT INTO enrollments
             (student_id, session_id, class_level_id, center_id, section, enrolled_on, source)
           VALUES ($1,$2,$3,$4,$5, (SELECT start_date FROM academic_sessions WHERE id = $2), $6)
           ON CONFLICT (student_id, session_id) DO NOTHING`,
          [e.student_id, toId, nextClass.id, e.center_id, e.section,
           move === "retain" ? "retained" : "promoted"],
        );

        if (ins.rowCount === 0) {
          // already placed next session by the teacher's promotion: just close this year's enrolment
          const done = await c.query("SELECT 1 FROM promotion_moves WHERE enrollment_id = $1 LIMIT 1", [e.id]);
          if (done.rows.length > 0) {
            await c.query("UPDATE enrollments SET status = 'completed' WHERE id = $1", [e.id]);
            alreadyMoved++;
          } else skipped++;
          continue;
        }
        await c.query("UPDATE enrollments SET status = 'completed' WHERE id = $1", [e.id]);
        await c.query(
          `INSERT INTO promotion_moves (run_id, student_id, enrollment_id, session_id,
              from_class_level_id, to_class_level_id, decision, basis, moved_by, reason)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [runId, e.student_id, e.id, fromId, e.class_level_id, nextClass.id,
           move === "retain" ? "retained" : "promoted", basis, user.uid, reason]);
        if (decided.basis === "unmarked") unmarked++;
        if (move === "retain") retained++; else promoted++;
      }

      await c.query(
        `UPDATE promotion_runs SET promoted_count=$2, retained_count=$3,
            graduated_count=$4, skipped_count=$5 WHERE id=$1`,
        [runId, promoted, retained, graduated, skipped],
      );

      if (makeCurrent) {
        await c.query("UPDATE academic_sessions SET is_current = FALSE WHERE is_current");
        await c.query("UPDATE academic_sessions SET is_current = TRUE WHERE id = $1", [toId]);
        await c.query("UPDATE academic_sessions SET is_locked = TRUE WHERE id = $1", [fromId]);
      }

      return { promoted: promoted + alreadyMoved, retained, graduated, skipped, unmarked, from: from.name, to: to.name };
    });

    await forgetCurrentSession();
    revalidatePath("/manage/promotions");
    revalidatePath("/students");
    revalidatePath("/dashboard");
    return {
      ok: `${result.from} → ${result.to}: ${result.promoted} promoted, ${result.retained} retained, ` +
          `${result.graduated} graduated, ${result.skipped} skipped ` +
          `(${result.unmarked} stayed in the same class because nobody had marked them).`,
      ...result,
    };
  } catch (err) {
    return { error: humanError(err, "Promotion failed.") };
  }
}
