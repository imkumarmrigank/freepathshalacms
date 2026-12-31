"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { tx } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { humanError } from "@/lib/human-error";
import { fmtDate } from "@/lib/format";
import { chain, EXAM_DAYS, inTerm } from "@/lib/term-dates";
import { workingDays } from "@/lib/term-dates-db";

export async function saveTerms(_prev: unknown, form: FormData) {
  const user = await requireRole("super_admin", "admin");
  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };
  const days = await workingDays(session);

  const [start, end1, end2, end3] = ["start", "end1", "end2", "end3"]
    .map((k) => String(form.get(k) ?? ""));
  if (![start, end1, end2, end3].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    return { error: "Fill in every date." };
  if (days.length === 0 || start < days[0] || end3 > String(session.end_date).slice(0, 10))
    return { error: "The terms must fall inside the session." };
  const terms = chain(days, start, end1, end2, end3);
  for (const t of terms) {
    if (t.end < t.start) return { error: `Term ${t.term} ends before it starts (${fmtDate(t.start)}).` };
    if (inTerm(days, t).length <= EXAM_DAYS)
      return { error: `Term ${t.term} needs more than ${EXAM_DAYS} working days.` };
  }

  try {
    await tx(async (c) => {
      await c.query("DELETE FROM session_terms WHERE session_id = $1", [session.id]);
      for (const t of terms)
        await c.query(
          "INSERT INTO session_terms (session_id, term_no, start_date, end_date, updated_by) VALUES ($1,$2,$3,$4,$5)",
          [session.id, t.term, t.start, t.end, user.uid]);
    });
  } catch (err) {
    return { error: humanError(err, "Could not save the term dates.") };
  }
  revalidatePath("/manage/terms");
  revalidatePath("/syllabus");
  revalidatePath("/teaching-plans");
  return { ok: "Term dates saved." };
}
