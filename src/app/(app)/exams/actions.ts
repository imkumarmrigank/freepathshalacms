"use server";
import { goTo } from "@/lib/go-to";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, canTouchCenter, effectiveTeacherIds } from "@/lib/auth";
import { one, query, tx } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { can, isGlobalRole, isTeaching } from "@/lib/roles";
import { isMonth, isSettableExamType } from "@/lib/exam-meta";
import { classPapers } from "@/lib/subject-settings-db";
import { partnerOf } from "@/lib/exam-pair";
import { isCentreType } from "@/lib/centre-meta";
import { humanError } from "@/lib/human-error";

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** A teacher may only work on classes they hold this session. */
async function assertCanTouchClass(
  user: Awaited<ReturnType<typeof requireUser>>,
  sessionId: number,
  classLevelId: number,
  centerId: number,
) {
  if (!can(user.role, "exams")) return "You can view tests and marks but not change them.";
  if (user.role === "super_admin") return null;
  if (!canTouchCenter(user, centerId)) return "That class is at another centre.";
  if (user.role === "mentor") return null;
  if (user.role === "center_manager") return null;
  const allotted = await one<{ id: number }>(
    `SELECT id FROM teacher_classes
      WHERE user_id = ANY($1::bigint[]) AND session_id = $2 AND class_level_id = $3`,
    [effectiveTeacherIds(user), sessionId, classLevelId],
  );
  return allotted ? null : "You are not allotted to this class. Ask your centre manager.";
}

/**
 * One test covers every subject, so this writes one paper per subject. They share
 * a title, type, date and term label, which is what groups them back together on
 * the progress report.
 */
export async function createExam(_prev: unknown, form: FormData) {
  const user = await requireUser();
  // Tests follow the centre's fixed formats, so only administrators set them.
  // Teachers and centre staff enter marks on the tests they are given.
  if (!isGlobalRole(user.role) || !can(user.role, "exams"))
    return { error: "Only administrators can create tests." };
  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };

  const title = str(form, "title");
  const classLevelIds = form.getAll("class_level_id").map(Number).filter(Boolean);
  const examDate = str(form, "exam_date");
  const defaultMax = Number(form.get("max_marks"));
  const defaultPassRaw = str(form, "pass_marks");
  const defaultPass = defaultPassRaw === null ? null : Number(defaultPassRaw);

  if (!title || classLevelIds.length === 0 || !examDate)
    return { error: "Month, class and date are all required." };
  // the name is a month chosen from the list, not free text
  if (!isMonth(title)) return { error: "Choose the month the test is held in." };
  if (!Number.isFinite(defaultMax) || defaultMax <= 0)
    return { error: "Maximum marks must be greater than zero." };

  const names = form.getAll("subject_name").map((v) => String(v).trim());
  const maxes = form.getAll("subject_max").map((v) => String(v).trim());
  const passes = form.getAll("subject_pass").map((v) => String(v).trim());

  type Paper = { subject: string; max: number; pass: number | null };
  const papers: Paper[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < names.length; i++) {
    const subject = names[i];
    if (subject === "") continue;                       // blank rows are just unused slots
    const key = subject.toLowerCase();
    if (seen.has(key)) return { error: `${subject} is listed twice.` };
    seen.add(key);

    const max = maxes[i] ? Number(maxes[i]) : defaultMax;
    const pass = passes[i] ? Number(passes[i]) : defaultPass;
    if (!Number.isFinite(max) || max <= 0)
      return { error: `Maximum marks for ${subject} must be greater than zero.` };
    if (pass !== null && (!Number.isFinite(pass) || pass < 0 || pass > max))
      return { error: `Pass marks for ${subject} must be between zero and ${max}.` };
    papers.push({ subject, max, pass });
  }

  if (papers.length === 0) return { error: "Add at least one subject." };

  // An administrator sets a test by kind of centre — every park centre, every
  // school centre, or both — and it reaches each open centre of that kind. A
  // centre's own staff still set tests for their centre alone.
  let centerIds: number[];
  if (isGlobalRole(user.role)) {
    const types = form.getAll("center_type").map(String).filter(isCentreType);
    if (types.length === 0)
      return { error: "Choose which kind of centre the test is for." };
    centerIds = (await query<{ id: number }>(
      `SELECT id FROM centers WHERE is_active AND center_type = ANY($1) ORDER BY code`,
      [types])).map((c) => c.id);
    if (centerIds.length === 0)
      return { error: "No open centre has that type yet. Set each centre's type under Administration → Centres first." };
  } else {
    centerIds = user.centerId ? [user.centerId] : [];
    if (centerIds.length === 0) return { error: "You are not attached to a centre." };
  }
  for (const id of centerIds)
    if (!canTouchCenter(user, id)) return { error: "One of those centres is not yours." };

  if (classLevelIds.length === 0) return { error: "Pick at least one class." };
  for (const centerId of centerIds) {
    for (const classLevelId of classLevelIds) {
      const denied = await assertCanTouchClass(user, session.id, classLevelId, centerId);
      if (denied) return { error: denied };
    }
  }

  const examType = String(form.get("exam_type") ?? "monthly");
  if (!isSettableExamType(examType)) return { error: "Pick the kind of test." };
  // the label is what ties the subjects together, so never leave it empty
  const termLabel = str(form, "term_label") ?? title;

  let firstId = 0;
  let written = 0;
  try {
    const out = await tx(async (c) => {
      let first = 0, count = 0;
      for (const centerId of centerIds) {
        for (const classLevelId of classLevelIds) {
          for (const paper of papers) {
            const { rows } = await c.query<{ id: number }>(
              `INSERT INTO exams (title, exam_type, subject, center_id, session_id, class_level_id,
                  exam_date, max_marks, pass_marks, term_label, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
              [title, examType, paper.subject, centerId, session.id, classLevelId,
               examDate, paper.max, paper.pass, termLabel, user.uid],
            );
            if (!first) first = rows[0].id;
            count++;
          }
        }
      }
      return { first, count };
    });
    firstId = out.first;
    written = out.count;
  } catch (err) {
    return { error: humanError(err, "Could not create the test.") };
  }

  revalidatePath("/exams");
  return goTo(written === 1
    ? `/exams/${firstId}`
    : `/exams?term=${encodeURIComponent(termLabel)}`);
}

/**
 * Changes a test that is already on the calendar. Class and centre stay put —
 * moving a paper to another roster would orphan the marks already entered —
 * but everything about the scheduling can be corrected, either for this one
 * subject or for every subject of the same test.
 */
export async function updateExam(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const examId = Number(form.get("exam_id"));

  const exam = await one<{
    id: number; center_id: number; class_level_id: number; session_id: number;
    term_label: string | null; title: string; max_marks: string; exam_type: string;
  }>(
    `SELECT id, center_id, class_level_id, session_id, term_label, title, max_marks, exam_type
       FROM exams WHERE id = $1`, [examId]);
  if (!exam) return { error: "Test not found." };

  const denied = await assertCanTouchClass(user, exam.session_id, exam.class_level_id, exam.center_id);
  if (denied) return { error: denied };

  const title = str(form, "title");
  const subject = str(form, "subject");
  const examDate = str(form, "exam_date");
  const examType = String(form.get("exam_type") ?? "monthly");
  // A test filed under a name the form no longer offers keeps that name; only a
  // change has to be to one of the four.
  if (!isSettableExamType(examType) && examType !== exam.exam_type)
    return { error: "Pick the kind of test." };
  const termLabel = str(form, "term_label") ?? title;
  const max = Number(form.get("max_marks"));
  const passRaw = str(form, "pass_marks");
  const pass = passRaw === null ? null : Number(passRaw);
  const applyToAll = form.get("apply_to_all") === "on";

  if (!title || !subject || !examDate)
    return { error: "Title, subject and date are all required." };
  if (!Number.isFinite(max) || max <= 0)
    return { error: "Maximum marks must be greater than zero." };
  if (pass !== null && (!Number.isFinite(pass) || pass < 0 || pass > max))
    return { error: `Pass marks must be between zero and ${max}.` };

  const highest = await one<{ top: string | null }>(
    "SELECT max(marks_obtained) AS top FROM exam_marks WHERE exam_id = $1", [examId]);
  if (highest?.top !== null && highest?.top !== undefined && Number(highest.top) > max)
    return { error: `Someone has already scored ${Number(highest.top)}. Raise the maximum, or correct the marks first.` };

  let changed = 0;
  try {
    changed = await tx(async (c) => {
      // this paper always changes, including its own subject name
      const own = await c.query(
        `UPDATE exams SET title=$2, subject=$3, exam_type=$4, exam_date=$5,
             max_marks=$6, pass_marks=$7, term_label=$8
           WHERE id=$1`,
        [examId, title, subject, examType, examDate, max, pass, termLabel]);
      let n = own.rowCount ?? 0;

      if (applyToAll) {
        // the rest of the test keeps its own subject and marking scheme, and
        // just picks up the new name, type and date
        const rest = await c.query(
          `UPDATE exams SET title=$2, exam_type=$3, exam_date=$4, term_label=$5
             WHERE id <> $1 AND session_id = $6 AND center_id = $7 AND class_level_id = $8
               AND COALESCE(term_label, title) = $9`,
          [examId, title, examType, examDate, termLabel, exam.session_id, exam.center_id,
           exam.class_level_id, exam.term_label ?? exam.title]);
        n += rest.rowCount ?? 0;
      }
      return n;
    });
  } catch (err) {
    return { error: humanError(err, "Could not save the test.") };
  }

  revalidatePath(`/exams/${examId}`);
  revalidatePath("/exams");
  return { ok: changed > 1 ? `Saved — ${changed} papers updated.` : "Test updated." };
}

/** Saves the whole class's marks in one go. */
export async function saveMarks(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const examId = Number(form.get("exam_id"));

  const exam = await one<{
    id: number; center_id: number; class_level_id: number; session_id: number;
    max_marks: string; status: string;
  }>(
    "SELECT id, center_id, class_level_id, session_id, max_marks, status FROM exams WHERE id = $1",
    [examId],
  );
  if (!exam) return { error: "Test not found." };

  const denied = await assertCanTouchClass(user, exam.session_id, exam.class_level_id, exam.center_id);
  if (denied) return { error: denied };

  const max = Number(exam.max_marks);
  type Entry = { studentId: number; marks: number | null; absent: boolean };
  const entries: Entry[] = [];

  for (const [key, value] of form.entries()) {
    if (!key.startsWith("m_")) continue;
    const studentId = Number(key.slice(2));
    if (!studentId) continue;
    const absent = form.get(`a_${studentId}`) === "on";
    const raw = String(value).trim();

    if (absent) { entries.push({ studentId, marks: null, absent: true }); continue; }
    if (raw === "") { entries.push({ studentId, marks: null, absent: false }); continue; }

    const marks = Number(raw);
    if (!Number.isFinite(marks) || marks < 0)
      return { error: "Marks must be a number of zero or more." };
    if (marks > max)
      return { error: `Marks cannot be above the maximum of ${max}.` };
    entries.push({ studentId, marks, absent: false });
  }

  if (entries.length === 0) return { error: "Nothing to save." };

  let saved = 0;
  try {
    await tx(async (c) => {
      const ids = entries.map((e) => e.studentId);
      // only students actually enrolled in this exam's class may be graded
      const { rows } = await c.query<{ student_id: number; id: number }>(
        `SELECT student_id, id FROM enrollments
          WHERE student_id = ANY($1::bigint[]) AND session_id = $2
            AND class_level_id = $3 AND center_id = $4`,
        [ids, exam.session_id, exam.class_level_id, exam.center_id],
      );
      const enrollmentOf = new Map(rows.map((r) => [r.student_id, r.id]));

      for (const e of entries) {
        const enrollmentId = enrollmentOf.get(e.studentId);
        if (!enrollmentId) continue;
        await c.query(
          `INSERT INTO exam_marks
             (exam_id, student_id, enrollment_id, marks_obtained, is_absent, entered_by, entered_at)
           VALUES ($1,$2,$3,$4,$5,$6, now())
           ON CONFLICT (exam_id, student_id) DO UPDATE
             SET marks_obtained = EXCLUDED.marks_obtained,
                 is_absent = EXCLUDED.is_absent,
                 enrollment_id = EXCLUDED.enrollment_id,
                 entered_by = EXCLUDED.entered_by,
                 entered_at = now()`,
          [examId, e.studentId, enrollmentId, e.marks, e.absent, user.uid],
        );
        saved++;
      }
    });
  } catch (err) {
    return { error: humanError(err, "Could not save the marks.") };
  }

  if (saved === 0) return { error: "Nothing was saved — the roster no longer matches this class." };
  revalidatePath(`/exams/${examId}`);
  revalidatePath("/exams");
  return { ok: `Marks saved for ${saved} student${saved === 1 ? "" : "s"}.` };
}

export async function setExamStatus(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const examId = Number(form.get("exam_id"));
  const status = String(form.get("status"));
  const exam = await one<{ center_id: number; class_level_id: number; session_id: number }>(
    "SELECT center_id, class_level_id, session_id FROM exams WHERE id = $1", [examId]);
  if (!exam) return { error: "Test not found." };
  const denied = await assertCanTouchClass(user, exam.session_id, exam.class_level_id, exam.center_id);
  if (denied) return { error: denied };

  // written and oral are one screen, so they are published or reopened together
  const partner = await partnerOf(examId);
  await query("UPDATE exams SET status = $2 WHERE id IN ($1, $3)", [examId, status, partner?.id ?? examId]);
  revalidatePath(`/exams/${examId}`);
  if (partner) revalidatePath(`/exams/${partner.id}`);
  return { ok: status === "published" ? "Results published." : "Reopened for editing." };
}

/**
 * Creates the standard monthly exam set for Nursery, KG and Class 1–3 across
 * every active centre in one click. The subjects and marks come from the
 * monthly template in exam-meta.ts. Only super_admin / admin may call this.
 */
export async function createMonthlyExams(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!isGlobalRole(user.role) || !can(user.role, "exams"))
    return { error: "Only administrators can create monthly exams." };

  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };

  const title = str(form, "title");
  const examDate = str(form, "exam_date");
  if (!title || !examDate) return { error: "Month and date are required." };
  if (!isMonth(title)) return { error: "Choose the month the test is held in." };

  const centers = await query<{ id: number }>(
    "SELECT id FROM centers WHERE is_active ORDER BY code");
  if (centers.length === 0) return { error: "No active centres found." };

  const classes = await query<{ id: number; name: string }>(
    `SELECT id, name FROM class_levels
      WHERE lower(name) IN ('nursery','kg','class 1','class 2','class 3','class 4')
      ORDER BY sequence`,
  );
  if (classes.length === 0) return { error: "Template classes (Nursery–Class 4) not found." };

  const papers = await classPapers(classes, "monthly");

  try {
    await tx(async (c) => {
      for (const centre of centers) {
        for (const cls of classes) {
          for (const paper of papers.get(cls.id) ?? []) {
            await c.query(
              `INSERT INTO exams (title, exam_type, subject, center_id, session_id,
                  class_level_id, exam_date, max_marks, pass_marks, optional, term_label, created_by)
               VALUES ($1,'monthly',$2,$3,$4,$5,$6,$7,$8,$9,$1,$10)`,
              [title, paper.subject, centre.id, session.id, cls.id,
               examDate, paper.max, paper.pass, paper.optional ? 1 : 0, user.uid],
            );
          }
        }
      }
    });
  } catch (err) {
    return { error: humanError(err, "Could not create the exams.") };
  }

  revalidatePath("/exams");
  return goTo(`/exams?type=monthly`);
}

/**
 * Creates the standard promotional (final) exam set for Nursery, KG and
 * Class 1–4 across every active centre in one click. Only super_admin / admin.
 */
export async function createPromotionalExams(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!isGlobalRole(user.role) || !can(user.role, "exams"))
    return { error: "Only administrators can create promotional exams." };

  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };

  const title = str(form, "title");
  const examDate = str(form, "exam_date");
  if (!title || !examDate) return { error: "Month and date are required." };
  if (!isMonth(title)) return { error: "Choose the month the test is held in." };

  const centers = await query<{ id: number }>(
    "SELECT id FROM centers WHERE is_active ORDER BY code");
  if (centers.length === 0) return { error: "No active centres found." };

  const classes = await query<{ id: number; name: string }>(
    `SELECT id, name FROM class_levels
      WHERE lower(name) IN ('nursery','kg','class 1','class 2','class 3','class 4')
      ORDER BY sequence`,
  );
  if (classes.length === 0) return { error: "Template classes (Nursery–Class 4) not found." };

  const papers = await classPapers(classes, "promotional");

  try {
    await tx(async (c) => {
      for (const centre of centers) {
        for (const cls of classes) {
          for (const paper of papers.get(cls.id) ?? []) {
            await c.query(
              `INSERT INTO exams (title, exam_type, subject, center_id, session_id,
                  class_level_id, exam_date, max_marks, pass_marks, optional, term_label, created_by)
               VALUES ($1,'promotional',$2,$3,$4,$5,$6,$7,$8,$9,$1,$10)`,
              [title, paper.subject, centre.id, session.id, cls.id,
               examDate, paper.max, paper.pass, paper.optional ? 1 : 0, user.uid],
            );
          }
        }
      }
    });
  } catch (err) {
    return { error: humanError(err, "Could not create the exams.") };
  }

  revalidatePath("/exams");
  return goTo(`/exams?type=promotional`);
}

export async function deleteExam(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!can(user.role, "exams")) return { error: "You can view tests and marks but not change them." };
  if (isTeaching(user.role)) return { error: "Ask your centre manager to delete a test." };
  const examId = Number(form.get("exam_id"));
  const exam = await one<{ center_id: number }>(
    "SELECT center_id FROM exams WHERE id = $1", [examId]);
  if (!exam) return { error: "Test not found." };
  if (!canTouchCenter(user, exam.center_id))
    return { error: "That test belongs to another centre." };

  await query("DELETE FROM exams WHERE id = $1", [examId]);
  revalidatePath("/exams");
  redirect("/exams");
}

/**
 * Written and oral marks from the one screen. Each box is checked against its
 * own paper's maximum, and nothing is saved unless both halves are valid.
 */
export async function savePairMarks(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const writtenId = Number(form.get("written_id"));
  const oralId = Number(form.get("oral_id"));

  const papers = await query<{
    id: number; subject: string; center_id: number; class_level_id: number; session_id: number;
    max_marks: string; status: string;
  }>(
    `SELECT id, subject, center_id, class_level_id, session_id, max_marks, status
       FROM exams WHERE id IN ($1, $2)`, [writtenId, oralId]);
  const written = papers.find((p) => p.id === writtenId);
  const oral = papers.find((p) => p.id === oralId);
  if (!written || !oral) return { error: "Test not found." };
  const partner = await partnerOf(writtenId);
  if (partner?.id !== oralId) return { error: "These two papers do not belong together." };
  if (written.status === "published" || oral.status === "published")
    return { error: "These results are published. Reopen the test to correct a mark." };

  const denied = await assertCanTouchClass(user, written.session_id, written.class_level_id, written.center_id);
  if (denied) return { error: denied };

  type Entry = { studentId: number; marks: number | null; absent: boolean };
  const read = (prefix: string, max: number, what: string): Entry[] | string => {
    const out: Entry[] = [];
    for (const [key, value] of form.entries()) {
      if (!key.startsWith(prefix)) continue;
      const studentId = Number(key.slice(prefix.length));
      if (!studentId) continue;
      if (form.get(`a_${studentId}`) === "on") { out.push({ studentId, marks: null, absent: true }); continue; }
      const raw = String(value).trim();
      if (raw === "") { out.push({ studentId, marks: null, absent: false }); continue; }
      const marks = Number(raw);
      if (!Number.isFinite(marks) || marks < 0) return `${what} marks must be a number of zero or more.`;
      if (marks > max) return `${what} marks cannot be above the maximum of ${max}.`;
      out.push({ studentId, marks, absent: false });
    }
    return out;
  };
  const w = read("w_", Number(written.max_marks), "Written");
  if (typeof w === "string") return { error: w };
  const o = read("o_", Number(oral.max_marks), "Oral");
  if (typeof o === "string") return { error: o };
  if (w.length + o.length === 0) return { error: "Nothing to save." };

  let saved = 0, entered = 0;
  try {
    await tx(async (c) => {
      const ids = [...new Set([...w, ...o].map((e) => e.studentId))];
      const { rows } = await c.query<{ student_id: number; id: number }>(
        `SELECT student_id, id FROM enrollments
          WHERE student_id = ANY($1::bigint[]) AND session_id = $2
            AND class_level_id = $3 AND center_id = $4`,
        [ids, written.session_id, written.class_level_id, written.center_id],
      );
      const enrollmentOf = new Map(rows.map((r) => [r.student_id, r.id]));
      const done = new Set<number>();
      const filled = new Set<number>();
      for (const [examId, entries] of [[writtenId, w], [oralId, o]] as const) {
        for (const e of entries) {
          const enrollmentId = enrollmentOf.get(e.studentId);
          if (!enrollmentId) continue;
          await c.query(
            `INSERT INTO exam_marks
               (exam_id, student_id, enrollment_id, marks_obtained, is_absent, entered_by, entered_at)
             VALUES ($1,$2,$3,$4,$5,$6, now())
             ON CONFLICT (exam_id, student_id) DO UPDATE
               SET marks_obtained = EXCLUDED.marks_obtained,
                   is_absent = EXCLUDED.is_absent,
                   enrollment_id = EXCLUDED.enrollment_id,
                   entered_by = EXCLUDED.entered_by,
                   entered_at = now()`,
            [examId, e.studentId, enrollmentId, e.marks, e.absent, user.uid],
          );
          done.add(e.studentId);
          if (e.absent || e.marks !== null) filled.add(e.studentId);
        }
      }
      saved = done.size;
      entered = filled.size;
    });
  } catch (err) {
    return { error: humanError(err, "Could not save the marks.") };
  }

  if (saved === 0) return { error: "Nothing was saved — the roster no longer matches this class." };
  revalidatePath(`/exams/${writtenId}`);
  revalidatePath(`/exams/${oralId}`);
  revalidatePath("/exams");
  const empty = saved - entered;
  return {
    ok: `Written and oral marks saved: ${entered} student${entered === 1 ? "" : "s"} entered`
      + (empty ? `, ${empty} still empty.` : "."),
  };
}
