/**
 * Academic year: April → March.
 * Three teaching terms of 3 months each, each followed by 15 days of revision/exams.
 *
 *   Term 1:     Apr 1  – Jun 30   (months 1–3 within term)
 *   Revision 1: Jul 1  – Jul 15
 *   Term 2:     Jul 16 – Oct 15   (months 1–3 within term)
 *   Revision 2: Oct 16 – Oct 31
 *   Term 3:     Nov 1  – Jan 31   (months 1–3 within term)
 *   Revision 3: Feb 1  – Feb 15
 *   Year end:   Feb 16 – Mar 31
 */

export const TERM_LABELS: Record<number, string> = {
  1: "Term 1 (Apr–Jun)",
  2: "Term 2 (Jul–Oct)",
  3: "Term 3 (Nov–Jan)",
};

export const MONTH_LABELS: Record<number, Record<number, string>> = {
  1: { 1: "April", 2: "May", 3: "June" },
  2: { 1: "August", 2: "September", 3: "October" },
  3: { 1: "November", 2: "December", 3: "January" },
};

/** A January-to-December year: the exams are in April (T1), August (T2) and December (T3). */
const CALENDAR_TERM_LABELS: Record<number, string> = {
  1: "Term 1 (Jan–Mar)",
  2: "Term 2 (May–Jul)",
  3: "Term 3 (Sep–Nov)",
};
const CALENDAR_MONTH_LABELS: Record<number, Record<number, string>> = {
  1: { 1: "January", 2: "February", 3: "March" },
  2: { 1: "May", 2: "June", 3: "July" },
  3: { 1: "September", 2: "October", 3: "November" },
};

type SessionDates = { start_date: string; end_date: string };

/** Runs January to December, allowing for one that opens in the December before. */
export function isCalendarYear(s: SessionDates) {
  const startMonth = String(s.start_date).slice(5, 7);
  return (startMonth === "12" || startMonth === "01") && String(s.end_date).slice(5, 7) === "12";
}

/** The term and month names a session's syllabus is read by. */
export function labelsFor(calendarYear: boolean) {
  return calendarYear
    ? { terms: CALENDAR_TERM_LABELS, months: CALENDAR_MONTH_LABELS }
    : { terms: TERM_LABELS, months: MONTH_LABELS };
}

export type TeachingPosition = {
  phase: "teaching";
  term: number;
  monthNo: number;
  weekNo: number;
};
export type RevisionPosition = { phase: "revision"; termJustFinished: number; label: string };
export type YearEndPosition  = { phase: "year_end" };
export type CurrentPosition  = TeachingPosition | RevisionPosition | YearEndPosition;

function calendarYearTerms(y: number) {
  return {
    terms: [
      { term: 1, start: new Date(`${y}-01-01`), end: new Date(`${y}-03-31T23:59:59`) },
      { term: 2, start: new Date(`${y}-05-01`), end: new Date(`${y}-07-31T23:59:59`) },
      { term: 3, start: new Date(`${y}-09-01`), end: new Date(`${y}-11-30T23:59:59`) },
    ],
    revisions: [
      { termJustFinished: 1, label: "Revision & T1 exams — April",
        start: new Date(`${y}-04-01`), end: new Date(`${y}-04-30T23:59:59`) },
      { termJustFinished: 2, label: "Revision & T2 exams — August",
        start: new Date(`${y}-08-01`), end: new Date(`${y}-08-31T23:59:59`) },
      { termJustFinished: 3, label: "Revision & T3 exams — December",
        start: new Date(`${y}-12-01`), end: new Date(`${y}-12-31T23:59:59`) },
    ],
    yearEnd: { start: new Date(8.64e15), end: new Date(8.64e15) },
  };
}

/**
 * Given the session's start year (e.g. 2025 for the 2025–26 session), return
 * the calendar boundaries for the three terms and their revision windows.
 */
export function termCalendar(startYear: number) {
  const y = startYear;
  return {
    terms: [
      {
        term: 1,
        start: new Date(`${y}-04-01`),
        end:   new Date(`${y}-06-30`),
      },
      {
        term: 2,
        start: new Date(`${y}-07-16`),
        end:   new Date(`${y}-10-15`),
      },
      {
        term: 3,
        start: new Date(`${y}-11-01`),
        end:   new Date(`${y + 1}-01-31`),
      },
    ],
    revisions: [
      { termJustFinished: 1, label: "Revision & Exams — Jul 1–15",
        start: new Date(`${y}-07-01`),     end: new Date(`${y}-07-15`) },
      { termJustFinished: 2, label: "Revision & Exams — Oct 16–31",
        start: new Date(`${y}-10-16`),     end: new Date(`${y}-10-31`) },
      { termJustFinished: 3, label: "Revision & Exams — Feb 1–15",
        start: new Date(`${y + 1}-02-01`), end: new Date(`${y + 1}-02-15`) },
    ],
    yearEnd: {
      start: new Date(`${y + 1}-02-16`),
      end:   new Date(`${y + 1}-03-31`),
    },
  };
}

/**
 * Return where in the academic calendar today falls.
 * `sessionStartDate` is the ISO date of the first day of the session
 * (typically "YYYY-04-01").
 */
export function currentPosition(session: SessionDates, now = new Date()): CurrentPosition {
  const cal = isCalendarYear(session)
    ? calendarYearTerms(Number(String(session.end_date).slice(0, 4)))
    : termCalendar(new Date(session.start_date).getFullYear());

  for (const rev of cal.revisions) {
    if (now >= rev.start && now <= rev.end)
      return { phase: "revision", termJustFinished: rev.termJustFinished, label: rev.label };
  }

  if (now >= cal.yearEnd.start && now <= cal.yearEnd.end)
    return { phase: "year_end" };

  for (const t of cal.terms) {
    if (now >= t.start && now <= t.end) {
      const daysIn    = Math.floor((now.getTime() - t.start.getTime()) / 86_400_000);
      const weekInTerm = Math.floor(daysIn / 7);
      const monthNo   = Math.min(3, Math.floor(weekInTerm / 4) + 1);
      const weekNo    = Math.min(4, (weekInTerm % 4) + 1);
      return { phase: "teaching", term: t.term, monthNo, weekNo };
    }
  }

  // Outside every range — either before April or very end of March: default.
  return { phase: "teaching", term: 1, monthNo: 1, weekNo: 1 };
}
