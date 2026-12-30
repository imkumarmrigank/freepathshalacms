/**
 * What each class is tested on: which subjects, whether written, oral or both,
 * the maximum marks, the pass mark, and whether the subject counts. Until an
 * administrator saves a class, the standard sheet in exam-meta applies.
 */
import { monthlySubjectsFor, orderSubjects, promotionalSubjectsFor, splitPaper } from "./exam-meta";

export type TestKind = "monthly" | "promotional";
export type SubjectMode = "both" | "written" | "oral";

export type SubjectSetting = {
  subject: string; optional: boolean; mode: SubjectMode;
  writtenMax: number | null; oralMax: number | null; pass: number | null;
};

export type Paper = { subject: string; max: number; pass: number | null; optional: boolean };

const standard = (className: string, kind: TestKind) =>
  (kind === "promotional" ? promotionalSubjectsFor : monthlySubjectsFor)(className) ?? [];

/** The standard sheet, one line per subject. */
export function defaultSettings(className: string, kind: TestKind): SubjectSetting[] {
  const by = new Map<string, SubjectSetting>();
  for (const p of standard(className, kind)) {
    const { base, part } = splitPaper(p.subject);
    const s = by.get(base) ?? {
      subject: base, optional: false, mode: "written" as SubjectMode,
      writtenMax: null, oralMax: null, pass: null,
    };
    if (part === "Oral") { s.oralMax = p.max; s.mode = s.writtenMax === null ? "oral" : "both"; }
    else { s.writtenMax = p.max; s.mode = s.oralMax === null ? "written" : "both"; }
    by.set(base, s);
  }
  return [...by.values()];
}

/** Saved lines laid over the standard sheet, in the order of the marks sheet. */
export function mergeSettings(
  className: string, kind: TestKind, saved: SubjectSetting[],
): SubjectSetting[] {
  const by = new Map(defaultSettings(className, kind).map((s) => [s.subject, s]));
  for (const s of saved) if (by.has(s.subject)) by.set(s.subject, s);
  return orderSubjects([...by.keys()]).map((k) => by.get(k)!);
}

/** The papers a test is made of. */
export function papersFor(className: string, kind: TestKind, settings: SubjectSetting[]): Paper[] {
  // subjects the standard sheet splits keep "(Written)" or "(Oral)" in the name,
  // so the mark lands in the right column of the report card
  const splits = new Set(standard(className, kind)
    .map((p) => splitPaper(p.subject)).filter((p) => p.part).map((p) => p.base));
  const round = (n: number) => Math.round(n * 100) / 100;
  return settings.flatMap((s): Paper[] => {
    const { optional } = s;
    if (s.mode === "both") {
      const w = s.writtenMax!, o = s.oralMax!;
      // one pass mark for the subject, shared between the halves in proportion
      const wp = s.pass === null ? null : round((s.pass * w) / (w + o));
      return [
        { subject: `${s.subject} (Written)`, max: w, pass: wp, optional },
        { subject: `${s.subject} (Oral)`, max: o, pass: s.pass === null ? null : round(s.pass - wp!), optional },
      ];
    }
    const oral = s.mode === "oral";
    const subject = oral ? `${s.subject} (Oral)`
      : splits.has(s.subject) ? `${s.subject} (Written)` : s.subject;
    return [{ subject, max: (oral ? s.oralMax : s.writtenMax)!, pass: s.pass, optional }];
  });
}
