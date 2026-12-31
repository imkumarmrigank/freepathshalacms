import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFeature, canTouchCenter } from "@/lib/auth";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { canEditSyllabus, canMarkSyllabus, isTeaching } from "@/lib/roles";
import { itemsFor, progressFor, unitById } from "@/lib/syllabus";
import { termsFor } from "@/lib/term-dates-db";
import { labelsFor } from "@/lib/term-calendar";
import { currentSession } from "@/lib/queries";
import MonthWork from "./MonthWork";
import { myClasses } from "../TeacherPlan";
import { syllabusPlan } from "@/lib/syllabus-plan";

export const metadata = { title: "Syllabus month · Pehchaan" };

export default async function SyllabusUnitPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ center?: string }>;
}) {
  const user = await requireFeature("syllabus");
  const { id } = await params;
  const sp = await searchParams;

  const unit = await unitById(Number(id), null);
  if (!unit) notFound();

  // an administrator may look at any centre; everyone else sees their own
  const centerId = canEditSyllabus(user.role)
    ? (Number(sp.center) || null)
    : (user.centerId ?? null);
  if (centerId && !canTouchCenter(user, centerId))
    return <Alert kind="bad">That centre is not yours.</Alert>;

  const [plain, progress, session] = await Promise.all([
    itemsFor(unit.id, centerId),
    centerId ? progressFor(unit.id, centerId) : Promise.resolve(null),
    currentSession(),
  ]);

  // the finish-by date of each line, for this year's syllabus
  const plan = session && Number(unit.session_id) === Number(session.id)
    ? await syllabusPlan(session, [unit.class_level_id]) : null;
  const due = new Map((plan?.lines ?? []).map((l) => [Number(l.id), l.due]));
  const items = plain.map((i) => ({ ...i, due: due.get(Number(i.id)) }));

  // a teacher ticks only a class allotted to them
  const allotted = !isTeaching(user.role)
    || (await myClasses(user, unit.session_id)).some((c) => Number(c.id) === Number(unit.class_level_id));

  const done = items.filter((i) => i.done_on).length;
  const mayMark = Boolean(centerId) && allotted
    && (canMarkSyllabus(user.role) || canEditSyllabus(user.role));

  const calendar = session ? await termsFor(session) : null;

  // teachers see the lines grouped by the week they were written for
  const currentWeekNo = isTeaching(user.role) ? 0 : undefined;

  return (
    <>
      <PageHeader
        title={`${unit.subject} — T${unit.term_no} · ${(calendar?.months ?? labelsFor(false).months)[unit.term_no]?.[unit.month_no] ?? `Month ${unit.month_no}`}`}
        subtitle={`${unit.class_name}${unit.heading ? ` · ${unit.heading}` : ""}`}
        back={{ href: "/syllabus", label: "Syllabus" }}
        right={canEditSyllabus(user.role)
          ? <Link href="/manage/syllabus" className="btn btn-ghost">Edit the syllabus</Link>
          : null}
      />

      {unit.outcome && (
        <Card className="mt-4">
          <div className="label-cap mb-1">By the end of this month</div>
          <p className="text-[14px] leading-relaxed">{unit.outcome}</p>
        </Card>
      )}

      {!allotted && (
        <div className="mt-4">
          <Alert kind="info">This class is not allotted to you, so you can read it but not tick it.</Alert>
        </div>
      )}

      {!centerId ? (
        <Alert kind="info">
          Pick a centre on the syllabus page to record what it has taught. What follows is
          the syllabus itself.
        </Alert>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Badge tone={progress?.status === "completed" ? "ok"
            : progress?.status === "in_progress" ? "warn" : "mute"}>
            {progress?.status === "completed" ? "Month complete"
              : progress?.status === "in_progress" ? "Under way" : "Not started"}
          </Badge>
          <span className="text-[13px] text-[var(--muted)]">
            {done} of {items.length} lines covered
            {progress?.completed_on ? ` · finished ${fmtDate(progress.completed_on)}` : ""}
            {progress?.marked_by_name ? ` · ${progress.marked_by_name}` : ""}
          </span>
        </div>
      )}

      <MonthWork
        unitId={unit.id}
        centerId={centerId}
        items={items}
        mayMark={mayMark}
        status={progress?.status ?? "not_started"}
        remarks={progress?.remarks ?? null}
        completedOn={progress?.completed_on ?? null}
        currentWeekNo={currentWeekNo}
      />
    </>
  );
}
