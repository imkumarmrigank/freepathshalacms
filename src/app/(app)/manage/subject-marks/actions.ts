"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { one, tx } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { humanError } from "@/lib/human-error";
import { splitPaper } from "@/lib/exam-meta";
import { defaultSettings, papersFor, type SubjectMode, type SubjectSetting } from "@/lib/subject-settings";

export async function saveSubjectMarks(_prev: unknown, form: FormData) {
  const user = await requireRole("super_admin", "admin");
  const classId = Number(form.get("class_level_id"));
  const kind = form.get("test_kind") === "promotional" ? "promotional" : "monthly";
  const cls = await one<{ name: string }>("SELECT name FROM class_levels WHERE id = $1", [classId]);
  const session = await currentSession();
  if (!cls || !session) return { error: "Choose a class." };

  const settings: SubjectSetting[] = [];
  for (const { subject } of defaultSettings(cls.name, kind)) {
    const mode = String(form.get(`mode_${subject}`)) as SubjectMode;
    if (!["both", "written", "oral"].includes(mode)) return { error: `Choose how ${subject} is examined.` };
    const num = (name: string) => {
      const v = String(form.get(`${name}_${subject}`) ?? "").trim();
      return v === "" ? null : Number(v);
    };
    const writtenMax = mode === "oral" ? null : num("written");
    const oralMax = mode === "written" ? null : num("oral");
    const bad = (m: number | null) => m === null || !Number.isFinite(m) || m <= 0 || m > 1000;
    if (mode !== "oral" && bad(writtenMax)) return { error: `Enter the written maximum for ${subject}.` };
    if (mode !== "written" && bad(oralMax)) return { error: `Enter the oral maximum for ${subject}.` };
    const total = (writtenMax ?? 0) + (oralMax ?? 0);
    const pass = num("pass");
    if (pass !== null && (!Number.isFinite(pass) || pass < 0 || pass > total))
      return { error: `Pass marks for ${subject} must be between 0 and ${total}.` };
    settings.push({ subject, optional: form.get(`optional_${subject}`) === "1", mode, writtenMax, oralMax, pass });
  }
  if (settings.length === 0) return { error: "This class has no standard test." };
  if (settings.every((s) => s.optional)) return { error: "At least one subject must be mandatory." };

  const papers = papersFor(cls.name, kind, settings);
  const bases = new Set(settings.map((s) => s.subject.toLowerCase()));
  let updated = 0, kept = 0;

  try {
    await tx(async (c) => {
      await c.query("DELETE FROM exam_subject_settings WHERE class_level_id = $1 AND test_kind = $2",
        [classId, kind]);
      for (const s of settings)
        await c.query(
          `INSERT INTO exam_subject_settings
              (class_level_id, test_kind, subject, optional, mode, written_max, oral_max, pass_marks, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [classId, kind, s.subject, s.optional ? 1 : 0, s.mode, s.writtenMax, s.oralMax, s.pass, user.uid]);

      // Tests of this session nobody has marked take the new settings. The rows
      // are locked first, so a mark cannot arrive while its paper is replaced.
      const { rows } = await c.query<{
        id: number; center_id: number; title: string; term_label: string | null;
        exam_date: string; subject: string; status: string; created_by: number | null;
      }>(
        `SELECT id, center_id, title, term_label, exam_date, subject, status, created_by
           FROM exams WHERE session_id = $1 AND class_level_id = $2 AND exam_type = $3
          FOR UPDATE`,
        [session.id, classId, kind]);
      const { rows: marked } = await c.query<{ exam_id: number }>(
        `SELECT DISTINCT m.exam_id FROM exam_marks m JOIN exams x ON x.id = m.exam_id
          WHERE x.session_id = $1 AND x.class_level_id = $2 AND x.exam_type = $3`,
        [session.id, classId, kind]);
      const hasMarks = new Set(marked.map((m) => Number(m.exam_id)));

      const tests = new Map<string, typeof rows>();
      for (const r of rows) {
        const key = `${r.center_id}|${(r.term_label ?? r.title).toLowerCase()}|${String(r.exam_date).slice(0, 10)}`;
        tests.set(key, [...(tests.get(key) ?? []), r]);
      }

      for (const test of tests.values()) {
        const have = new Set(test.map((r) => splitPaper(r.subject).base.toLowerCase()));
        // only full standard tests; one somebody built by hand is left as built
        if (have.size !== bases.size || [...have].some((b) => !bases.has(b))) continue;
        if (test.some((r) => hasMarks.has(Number(r.id)) || r.status === "published")) { kept++; continue; }

        const byName = new Map(test.map((r) => [r.subject.toLowerCase(), r]));
        const head = test[0];
        for (const p of papers) {
          const old = byName.get(p.subject.toLowerCase());
          if (old) {
            byName.delete(p.subject.toLowerCase());
            await c.query("UPDATE exams SET max_marks = $2, pass_marks = $3, optional = $4 WHERE id = $1",
              [old.id, p.max, p.pass, p.optional ? 1 : 0]);
          } else {
            await c.query(
              `INSERT INTO exams (title, exam_type, subject, center_id, session_id, class_level_id,
                  exam_date, max_marks, pass_marks, optional, term_label, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
              [head.title, kind, p.subject, head.center_id, session.id, classId,
               String(head.exam_date).slice(0, 10), p.max, p.pass, p.optional ? 1 : 0,
               head.term_label, head.created_by]);
          }
        }
        for (const gone of byName.values()) await c.query("DELETE FROM exams WHERE id = $1", [gone.id]);
        updated++;
      }
    });
  } catch (err) {
    return { error: humanError(err, "Could not save the settings.") };
  }

  revalidatePath("/manage/subject-marks");
  revalidatePath("/exams");
  const n = (x: number) => `${x} test${x === 1 ? "" : "s"}`;
  return {
    ok: `Saved for ${cls.name}, ${kind} test. New tests will use these settings.` +
      (updated ? ` ${n(updated)} with no marks yet updated.` : "") +
      (kept ? ` ${n(kept)} already marked or published left unchanged.` : ""),
  };
}
