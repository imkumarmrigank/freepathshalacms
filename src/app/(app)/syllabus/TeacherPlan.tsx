import { Alert } from "@/components/ui";
import { effectiveTeacherIds, type SessionUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { today } from "@/lib/format";
import { syllabusPlan, weekEnd } from "@/lib/syllabus-plan";
import MyPlan, { type MyLine } from "./MyPlan";

/** The classes allotted to a teacher this session, lowest first. */
export function myClasses(user: SessionUser, sessionId: number) {
  return query<{ id: number; name: string }>(
    `SELECT DISTINCT cl.id, cl.name, cl.sequence FROM teacher_classes tc
       JOIN class_levels cl ON cl.id = tc.class_level_id
      WHERE tc.user_id = ANY($1::bigint[]) AND tc.session_id = $2
      ORDER BY cl.sequence`,
    [effectiveTeacherIds(user), sessionId]);
}

/** What a teacher's own classes owe today, this week and soon, ready to tick. */
export default async function TeacherPlan({
  user, session,
}: {
  user: SessionUser;
  session: { id: number; start_date: string | Date; end_date: string | Date };
}) {
  if (!user.centerId) return null;
  const classes = await myClasses(user, session.id);
  if (classes.length === 0)
    return (
      <div className="mt-4">
        <Alert kind="warn">No class is allotted to you, so there is no syllabus to tick. Ask your centre manager.</Alert>
      </div>
    );

  const { lines } = await syllabusPlan(session, classes.map((c) => c.id));
  const ticks = await query<{ item_id: number }>(
    "SELECT item_id FROM syllabus_item_ticks WHERE center_id = $1 AND item_id = ANY($2::bigint[])",
    [user.centerId, lines.map((l) => l.id)]);
  const done = new Set(ticks.map((t) => Number(t.item_id)));

  const now = today(), sunday = weekEnd(now);
  const later = new Date(`${sunday}T00:00:00Z`);
  later.setUTCDate(later.getUTCDate() + 14);
  const horizon = later.toISOString().slice(0, 10);
  const name = new Map(classes.map((c) => [Number(c.id), c.name]));

  const mine: MyLine[] = lines
    .filter((l) => l.due <= horizon && !(l.due < now && done.has(Number(l.id))))
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((l) => ({
      id: Number(l.id), className: name.get(Number(l.class_level_id)) ?? "", subject: l.subject,
      text: l.text, due: l.due, done: done.has(Number(l.id)),
      group: l.due < now ? "overdue" : l.due <= sunday ? "week" : "next",
    }));

  return (
    <section className="mt-4 mb-6">
      <p className="mb-3 text-[13px] text-[var(--muted)]">
        {done.size} of {lines.length} lines done this year in {classes.map((c) => c.name).join(", ")}.
        Tick each line once it is taught.
      </p>
      {mine.length === 0
        ? <Alert kind="ok">Nothing is due in the next two weeks.</Alert>
        : <MyPlan lines={mine} centerId={user.centerId} />}
    </section>
  );
}
