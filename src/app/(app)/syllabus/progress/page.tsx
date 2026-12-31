import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, currentSession, listClasses } from "@/lib/queries";
import { Alert, Card, Empty, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import { fmtDate, today } from "@/lib/format";
import { syllabusPlan } from "@/lib/syllabus-plan";

export const metadata = { title: "Syllabus progress · Pehchaan" };

export default async function SyllabusProgressPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireRole("super_admin", "admin");
  const sp = await searchParams;
  const [centers, classes, session] = await Promise.all([
    centersForUser(user), listClasses(), currentSession(),
  ]);
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;

  const [groups, teachers, { lines, saved }] = await Promise.all([
    // every class that has children on the roll, centre by centre
    query<{ center_id: number; center_name: string; class_level_id: number; class_name: string }>(
      `SELECT ce.id AS center_id, ce.name AS center_name, cl.id AS class_level_id, cl.name AS class_name
         FROM enrollments e
         JOIN students s ON s.id = e.student_id AND s.status = 'active'
         JOIN centers ce ON ce.id = e.center_id
         JOIN class_levels cl ON cl.id = e.class_level_id
        WHERE e.session_id = $1 AND e.status = 'active'
        GROUP BY ce.id, ce.name, ce.code, cl.id, cl.name, cl.sequence
        ORDER BY ce.code, cl.sequence`, [session.id]),
    query<{ center_id: number; class_level_id: number; name: string }>(
      `SELECT tc.center_id, tc.class_level_id, u.name FROM teacher_classes tc
         JOIN users u ON u.id = tc.user_id AND u.is_active
        WHERE tc.session_id = $1 ORDER BY u.name`, [session.id]),
    syllabusPlan(session, classes.map((c) => c.id)),
  ]);
  const ticks = await query<{ item_id: number; center_id: number }>(
    "SELECT item_id, center_id FROM syllabus_item_ticks WHERE item_id = ANY($1::bigint[])",
    [lines.map((l) => l.id)]);
  const done = new Set(ticks.map((t) => `${t.center_id}|${t.item_id}`));
  const now = today();

  const rows = groups
    .filter((g) => (!Number(sp.center) || Number(g.center_id) === Number(sp.center))
      && (!Number(sp.class) || Number(g.class_level_id) === Number(sp.class)))
    .map((g) => {
      const mine = lines.filter((l) => Number(l.class_level_id) === Number(g.class_level_id));
      // due means its date has passed: today's line is not yet late
      const due = mine.filter((l) => l.due < now);
      const ticked = (l: { id: number }) => done.has(`${g.center_id}|${l.id}`);
      return {
        ...g,
        teachers: teachers.filter((t) => Number(t.center_id) === Number(g.center_id)
          && Number(t.class_level_id) === Number(g.class_level_id)).map((t) => t.name).join(", "),
        total: mine.length, due: due.length, dueDone: due.filter(ticked).length,
        done: mine.filter(ticked).length,
      };
    })
    .filter((r) => r.total > 0);

  return (
    <>
      <PageHeader title="Syllabus progress"
        subtitle={`What should be taught before ${fmtDate(now)}, against what teachers have ticked`}
        right={<Link href="/syllabus" className="btn btn-ghost">Syllabus</Link>} />
      {!saved && (
        <div className="mt-4">
          <Alert kind="warn">
            Term dates are not saved yet, so these use the suggested dates.{" "}
            <Link href="/manage/terms" className="underline">Set the term dates</Link>
          </Alert>
        </div>
      )}
      <div className="mt-4"><Filters centers={centers} classes={classes} current={sp} /></div>
      <Card className="mt-4" pad={false}>
        {rows.length === 0 ? (
          <Empty title="Nothing to show" hint="No class with a syllabus has children on the roll here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th>Centre</th><th>Class</th><th>Teacher</th><th>Due so far</th><th>Done of those</th>
                  <th>Behind</th><th>Done this year</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.center_id}-${r.class_level_id}`}>
                    <td className="font-medium">
                      <Link href={`/syllabus?center=${r.center_id}&class=${r.class_level_id}`}
                        className="hover:text-[var(--brand)]">{r.center_name}</Link>
                    </td>
                    <td>{r.class_name}</td>
                    <td className="text-[var(--muted)]">{r.teachers || "No teacher allotted"}</td>
                    <td className="tabular-nums">{r.due}</td>
                    <td className="tabular-nums">{r.dueDone}</td>
                    <td className={`tabular-nums font-semibold ${r.due - r.dueDone > 0 ? "text-[#b91c1c]" : "text-[#15803d]"}`}>
                      {r.due - r.dueDone}
                    </td>
                    <td className="tabular-nums">{r.done} of {r.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
