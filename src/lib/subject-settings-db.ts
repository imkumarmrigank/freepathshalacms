import "server-only";
import { query } from "./db";
import { mergeSettings, papersFor, type SubjectMode, type SubjectSetting, type TestKind } from "./subject-settings";

export async function settingsFor(
  classLevelId: number, className: string, kind: TestKind,
): Promise<SubjectSetting[]> {
  const rows = await query<{
    subject: string; optional: number; mode: SubjectMode;
    written_max: string | null; oral_max: string | null; pass_marks: string | null;
  }>(
    `SELECT subject, optional, mode, written_max, oral_max, pass_marks
       FROM exam_subject_settings WHERE class_level_id = $1 AND test_kind = $2`,
    [classLevelId, kind]);
  const n = (v: string | null) => (v === null ? null : Number(v));
  return mergeSettings(className, kind, rows.map((r) => ({
    subject: r.subject, optional: Boolean(Number(r.optional)), mode: r.mode,
    writtenMax: n(r.written_max), oralMax: n(r.oral_max), pass: n(r.pass_marks),
  })));
}

/** The papers to create for each class, as set on the Subjects and marks page. */
export async function classPapers(classes: { id: number; name: string }[], kind: TestKind) {
  return new Map(await Promise.all(classes.map(async (c) =>
    [c.id, papersFor(c.name, kind, await settingsFor(c.id, c.name, kind))] as const)));
}
