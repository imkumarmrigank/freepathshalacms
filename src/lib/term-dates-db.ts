import "server-only";
import { query } from "./db";
import { weekOffDays } from "./attendance";
import { isWeekOff } from "./week";
import { fmtDate, today } from "./format";
import { currentPosition, isCalendarYear, labelsFor, type CurrentPosition } from "./term-calendar";
import { positionIn, type Term } from "./term-dates";

type Session = { id: number; start_date: string | Date; end_date: string | Date };
const iso = (d: string | Date) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);

/** Every day of the session that is neither the weekly day off nor a holiday for all centres. */
export async function workingDays(session: Session): Promise<string[]> {
  const [weekOff, closed] = await Promise.all([
    weekOffDays(),
    query<{ start_date: string; end_date: string }>(
      `SELECT start_date, end_date FROM calendar_events
        WHERE affects_attendance AND center_id IS NULL AND end_date >= $1 AND start_date <= $2`,
      [iso(session.start_date), iso(session.end_date)]),
  ]);
  const days: string[] = [];
  const d = new Date(`${iso(session.start_date)}T00:00:00Z`);
  for (let day = iso(d); day <= iso(session.end_date); d.setUTCDate(d.getUTCDate() + 1), day = iso(d))
    if (!isWeekOff(day, weekOff) && !closed.some((c) => iso(c.start_date) <= day && day <= iso(c.end_date)))
      days.push(day);
  return days;
}

/** The dates an administrator saved; empty until all three terms are set. */
export async function savedTerms(sessionId: number): Promise<Term[]> {
  const rows = await query<{ term_no: number; start_date: string; end_date: string }>(
    "SELECT term_no, start_date, end_date FROM session_terms WHERE session_id = $1 ORDER BY term_no",
    [sessionId]);
  return rows.length === 3
    ? rows.map((r) => ({ term: Number(r.term_no), start: iso(r.start_date), end: iso(r.end_date) }))
    : [];
}

/**
 * The names of the terms and months, and where today falls. Saved term dates
 * decide it; until they are saved, the standard calendar does.
 */
export async function termsFor(session: Session): Promise<{
  terms: Record<number, string>; months: Record<number, Record<number, string>>; position: CurrentPosition;
}> {
  const dates = { start_date: iso(session.start_date), end_date: iso(session.end_date) };
  const names = labelsFor(isCalendarYear(dates));
  const saved = await savedTerms(session.id);
  if (saved.length === 0) return { ...names, position: currentPosition(dates) };
  const short = (d: string) => fmtDate(d).slice(0, 6);
  return {
    months: names.months,
    terms: Object.fromEntries(saved.map((t) =>
      [t.term, `Term ${t.term} (${short(t.start)} – ${short(t.end)})`])),
    position: positionIn(saved, await workingDays(session), today()),
  };
}
