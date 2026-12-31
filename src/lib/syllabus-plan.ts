import "server-only";
import { query } from "./db";
import { EXAM_DAYS, inTerm, suggestTerms } from "./term-dates";
import { savedTerms, workingDays } from "./term-dates-db";

/**
 * When each syllabus line is to be finished. A term's lines, subject by subject
 * and in their written order, are spread evenly over its teaching days (the term
 * less the last 15, which are for exams and marks). Nothing is stored: move a
 * term date or add a holiday and the dates follow.
 */
export type PlanLine = {
  id: number; unit_id: number; class_level_id: number; subject: string;
  term_no: number; text: string; due: string;
};

type Session = { id: number; start_date: string | Date; end_date: string | Date };

export async function syllabusPlan(session: Session, classIds: number[]) {
  const [days, saved] = await Promise.all([workingDays(session), savedTerms(session.id)]);
  const end = (typeof session.end_date === "string" ? session.end_date : session.end_date.toISOString()).slice(0, 10);
  const terms = saved.length ? saved : days.length ? suggestTerms(days, end) : [];
  if (!classIds.length || !terms.length) return { lines: [] as PlanLine[], saved: saved.length > 0 };

  const rows = await query<Omit<PlanLine, "due">>(
    `SELECT i.id, u.id AS unit_id, u.class_level_id, u.subject, u.term_no, i.text
       FROM syllabus_items i JOIN syllabus_units u ON u.id = i.unit_id
      WHERE u.session_id = $1 AND u.class_level_id = ANY($2::bigint[])
      ORDER BY u.class_level_id, u.subject, u.term_no, u.month_no, u.id, i.week_no, i.position, i.id`,
    [session.id, classIds]);

  const groups = new Map<string, Omit<PlanLine, "due">[]>();
  for (const r of rows) {
    const key = `${r.class_level_id}|${r.subject}|${r.term_no}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const lines: PlanLine[] = [];
  for (const group of groups.values()) {
    const term = terms.find((t) => t.term === Number(group[0].term_no));
    if (!term) continue;
    const all = inTerm(days, term);
    const teaching = all.length > EXAM_DAYS ? all.slice(0, -EXAM_DAYS) : all;
    group.forEach((line, k) => {
      const at = Math.ceil(((k + 1) * teaching.length) / group.length) - 1;
      lines.push({ ...line, due: teaching[at] ?? term.end });
    });
  }
  return { lines, saved: saved.length > 0 };
}

/** The last day of the week `date` falls in, Monday to Sunday. */
export function weekEnd(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}
