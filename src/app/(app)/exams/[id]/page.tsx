import { notFound, redirect } from "next/navigation";
import { requireUser, canTouchCenter, effectiveTeacherIds } from "@/lib/auth";
import { canSeeExams } from "@/lib/menu-overrides";
import { onRoll, sessionIsPast } from "@/lib/roll";
import { one, query } from "@/lib/db";
import { Alert, Badge, Card, Empty, PageHeader, StatCard } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { EXAM_TYPE_LABEL, grade, percentage } from "@/lib/exam-meta";
import MarksSheet, { type MarkRow } from "./MarksSheet";
import PublishToggle from "./PublishToggle";
import EditExam from "./EditExam";
import PairSheet, { type PairRow } from "./PairSheet";
import { partnerOf } from "@/lib/exam-pair";
import { splitPaper } from "@/lib/exam-meta";
import { can, isGlobalRole, isTeaching } from "@/lib/roles";

export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!(await canSeeExams(user.role))) redirect("/dashboard?denied=1");
  const { id } = await params;
  const examId = Number(id);

  const exam = await one<{
    id: number; title: string; subject: string; exam_type: string; exam_date: string;
    max_marks: string; pass_marks: string | null; term_label: string | null; status: string;
    center_id: number; class_level_id: number; session_id: number;
    class_name: string; center_name: string; session_name: string; created_by_name: string | null;
  }>(
    `SELECT e.*, cl.name AS class_name, ce.name AS center_name, s.name AS session_name,
            u.name AS created_by_name
       FROM exams e
       JOIN class_levels cl ON cl.id = e.class_level_id
       JOIN centers ce ON ce.id = e.center_id
       JOIN academic_sessions s ON s.id = e.session_id
       LEFT JOIN users u ON u.id = e.created_by
      WHERE e.id = $1`,
    [examId],
  );
  if (!exam) notFound();
  if (!canTouchCenter(user, exam.center_id))
    return <Alert kind="bad">This test belongs to another centre.</Alert>;

  // Teachers may only edit tests for a class they hold.
  const viewOnly = !can(user.role, "exams");
  let canEdit = !viewOnly && !isTeaching(user.role);
  if (isTeaching(user.role)) {
    const allotted = await one<{ id: number }>(
      `SELECT id FROM teacher_classes
        WHERE user_id = ANY($1::bigint[]) AND session_id = $2 AND class_level_id = $3`,
      [effectiveTeacherIds(user), exam.session_id, exam.class_level_id],
    );
    canEdit = Boolean(allotted);
  }

  // the other subjects of the same test, which an edit can carry along
  const siblings = await one<{ n: string }>(
    `SELECT count(*) AS n FROM exams
      WHERE id <> $1 AND session_id = $2 AND center_id = $3 AND class_level_id = $4
        AND COALESCE(term_label, title) = $5`,
    [examId, exam.session_id, exam.center_id, exam.class_level_id,
     exam.term_label ?? exam.title],
  );

  const past = await sessionIsPast(exam.session_id);
  const rows = await query<MarkRow>(
    `SELECT s.id AS student_id, s.enrollment_no, s.first_name, s.last_name, e.roll_no,
            m.marks_obtained, COALESCE(m.is_absent, FALSE) AS is_absent
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       LEFT JOIN exam_marks m ON m.exam_id = $1 AND m.student_id = s.id
      WHERE e.session_id = $2 AND e.class_level_id = $3 AND e.center_id = $4
        AND (${onRoll(past)}${past ? " OR m.id IS NOT NULL" : ""})
      ORDER BY e.roll_no NULLS LAST, s.first_name`,
    [examId, exam.session_id, exam.class_level_id, exam.center_id],
  );

  // a written paper with an oral half (or the other way round) is entered on one
  // screen; the figures at the top are then for the subject as a whole
  const partner = await partnerOf(examId);
  const split = splitPaper(exam.subject);
  const writtenFirst = split.part === "Written";
  const pair = partner ? {
    writtenId: writtenFirst ? exam.id : partner.id,
    oralId: writtenFirst ? partner.id : exam.id,
    writtenMax: Number(writtenFirst ? exam.max_marks : partner.max_marks),
    oralMax: Number(writtenFirst ? partner.max_marks : exam.max_marks),
  } : null;
  const pairRows = pair ? await query<PairRow>(
    `SELECT s.id AS student_id, s.enrollment_no, s.first_name, s.last_name, e.roll_no,
            w.marks_obtained AS written, o.marks_obtained AS oral,
            (COALESCE(w.is_absent, FALSE) OR COALESCE(o.is_absent, FALSE)) AS is_absent
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       LEFT JOIN exam_marks w ON w.exam_id = $1 AND w.student_id = s.id
       LEFT JOIN exam_marks o ON o.exam_id = $2 AND o.student_id = s.id
      WHERE e.session_id = $3 AND e.class_level_id = $4 AND e.center_id = $5
        AND (${onRoll(past)}${past ? " OR w.id IS NOT NULL OR o.id IS NOT NULL" : ""})
      ORDER BY e.roll_no NULLS LAST, s.first_name`,
    [pair.writtenId, pair.oralId, exam.session_id, exam.class_level_id, exam.center_id],
  ) : [];

  const max = pair ? pair.writtenMax + pair.oralMax : Number(exam.max_marks);
  // the two halves of a subject carry its one pass mark between them
  const passes = pair ? [exam.pass_marks, partner!.pass_marks] : [exam.pass_marks];
  const pass = passes.some((p) => p === null) ? null : passes.reduce((n, p) => n + Number(p), 0);
  const scored = pair
    ? pairRows.filter((r) => !r.is_absent && (r.written !== null || r.oral !== null))
        .map((r) => Number(r.written ?? 0) + Number(r.oral ?? 0))
    : rows
      .filter((r) => !r.is_absent && r.marks_obtained !== null)
      .map((r) => Number(r.marks_obtained));

  const avg = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;
  const highest = scored.length ? Math.max(...scored) : null;
  const passedCount = pass === null ? null : scored.filter((n) => n >= pass).length;

  return (
    <>
      <PageHeader
        title={exam.title}
        subtitle={`${pair ? `${split.base} (Written + Oral)` : exam.subject} · ${EXAM_TYPE_LABEL[exam.exam_type] ?? exam.exam_type} · ${
          exam.class_name} · ${exam.center_name} · ${fmtDate(exam.exam_date)}`}
        back={{ href: past ? `/exams?session=${exam.session_id}` : "/exams", label: "Tests and marks" }}
        right={
          <>
            {exam.status === "published"
              ? <Badge tone="ok">Published</Badge>
              : <Badge tone="warn">Draft</Badge>}
            {canEdit && <PublishToggle examId={exam.id} status={exam.status} />}
          </>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        <StatCard label="Students" value={rows.length} hint="on the roll" />
        <StatCard label="Class average"
          value={avg === null ? "—" : `${Math.round(avg * 10) / 10}`}
          hint={avg === null ? "no marks yet" : `out of ${max} · ${percentage(avg, max)}%`} />
        <StatCard label="Highest" value={highest === null ? "—" : highest}
          hint={highest === null ? "" : grade(percentage(highest, max))} tone="ok" />
        <StatCard label="Passed"
          value={passedCount === null ? "—" : `${passedCount}/${scored.length}`}
          hint={pass === null ? "no pass mark set" : `pass mark ${pass}`}
          tone={passedCount !== null && scored.length > 0 && passedCount < scored.length ? "warn" : "default"} />
      </div>

      {!canEdit && (
        <div className="mb-4">
          <Alert kind="info">
            {viewOnly ? "You have view-only access to these results." : <>
            You can see these results, but only a teacher allotted to {exam.class_name} or the
            centre manager can change them.</>}
          </Alert>
        </div>
      )}
      {canEdit && exam.status === "published" && (
        <div className="mb-4">
          <Alert kind="warn">
            These results are published. Reopen the test if you need to correct a mark.
          </Alert>
        </div>
      )}

      {canEdit && (
        <div className="mb-5">
          <EditExam exam={exam} siblings={Number(siblings?.n ?? 0)} />
        </div>
      )}

      {rows.length === 0 ? (
        <Card pad={false}>
          <Empty title="No students in this class"
            hint="Nobody is enrolled in this class for the selected centre and session." />
        </Card>
      ) : pair ? (
        <PairSheet rows={pairRows} subject={split.base} {...pair}
          readOnly={!canEdit || exam.status === "published"} />
      ) : (
        <MarksSheet rows={rows} examId={exam.id} maxMarks={max} passMarks={pass}
          readOnly={!canEdit || exam.status === "published"} />
      )}
    </>
  );
}
