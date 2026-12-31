/**
 * Terms counted in working days. Each of the first two is 105 — 90 to finish the
 * syllabus and the last 15 for exams and entering marks — and the third takes
 * what is left of the session. Shared by server and client.
 *
 * `days` is every working day of the session, in order, as ISO dates.
 */
export const TERM_DAYS = 105;
export const EXAM_DAYS = 15;

export type Term = { term: number; start: string; end: string };

export const firstOnOrAfter = (days: string[], date: string) => days.find((d) => d >= date) ?? null;
export const firstAfter = (days: string[], date: string) => days.find((d) => d > date) ?? null;
export const inTerm = (days: string[], t: { start: string; end: string }) =>
  days.filter((d) => d >= t.start && d <= t.end);

/** The last day of a full-length term starting on `start`. */
export function fullTermEnd(days: string[], start: string) {
  const at = days.findIndex((d) => d >= start);
  if (at < 0) return days[days.length - 1];
  return days[Math.min(at + TERM_DAYS, days.length) - 1];
}

/**
 * The three terms from the first day and the two dates that end Term 1 and
 * Term 2: each later term opens on the working day after the one before.
 */
export function chain(
  days: string[], start: string, end1: string, end2: string, end3: string,
): Term[] {
  const start2 = firstAfter(days, end1) ?? end1;
  const start3 = firstAfter(days, end2) ?? end2;
  return [
    { term: 1, start, end: end1 },
    { term: 2, start: start2, end: end2 },
    { term: 3, start: start3, end: end3 },
  ];
}

export function suggestTerms(days: string[], sessionEnd: string): Term[] {
  const start = days[0];
  const end1 = fullTermEnd(days, start);
  const end2 = fullTermEnd(days, firstAfter(days, end1) ?? end1);
  return chain(days, start, end1, end2, sessionEnd);
}

/** Where `today` falls: in teaching (month and week of the term), exams, or after the last term. */
export function positionIn(terms: Term[], days: string[], today: string) {
  const t = terms.find((x) => today <= x.end);
  if (!t) return { phase: "year_end" as const };
  const all = inTerm(days, t);
  const teaching = Math.max(1, all.length - EXAM_DAYS);
  const i = Math.max(0, all.filter((d) => d <= today).length - 1);
  if (i >= teaching)
    return { phase: "revision" as const, termJustFinished: t.term, label: `Revision & T${t.term} exams` };
  // the syllabus is three months of four weeks: spread them over the teaching days
  const months = (i * 3) / teaching;
  return {
    phase: "teaching" as const, term: t.term,
    monthNo: Math.floor(months) + 1, weekNo: Math.floor((months % 1) * 4) + 1,
  };
}
