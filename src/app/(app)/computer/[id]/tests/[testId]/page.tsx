import Link from "next/link";
import { notFound } from "next/navigation";
import { canTouchCenter, requireFeature } from "@/lib/auth";
import { currentSession } from "@/lib/queries";
import { Alert, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { marksFor, playersOf, courseById, testById } from "@/lib/computer";
import { CourseMarksSheet } from "../../../CourseForms";

export default async function CourseTestPage({
  params,
}: { params: Promise<{ id: string; testId: string }> }) {
  const user = await requireFeature("computer");
  const { id, testId } = await params;
  const course = await courseById(Number(id));
  const test = await testById(Number(testId));
  if (!course || !test || test.course_id !== course.id || !canTouchCenter(user, course.center_id))
    notFound();

  const session = await currentSession();
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;

  const [players, saved] = await Promise.all([playersOf(course.id, session.id), marksFor(test.id)]);

  return (
    <>
      <Link href={`/computer/${course.id}?tab=tests`}
        className="mb-2 inline-block text-[13px] text-[var(--muted)] hover:underline">
        ← {course.name} · {course.center_name}
      </Link>
      <PageHeader title={test.title}
        subtitle={`${fmtDate(test.test_date)} · out of ${Number(test.max_marks)} · ${players.length} learning`} />
      {players.length === 0
        ? <Alert kind="warn">Nobody is on this course&rsquo;s list yet.</Alert>
        : <CourseMarksSheet testId={test.id} max={Number(test.max_marks)} players={players} saved={saved} />}
    </>
  );
}
