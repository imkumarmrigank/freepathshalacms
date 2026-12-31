import Link from "next/link";
import TeacherPlan from "../syllabus/TeacherPlan";
import { requireFeature } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, currentSession, listClasses, resolveCenterId } from "@/lib/queries";
import { Alert, Badge, Card, Empty, Meter, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import Pager from "@/components/Pager";
import { pageFrom, pageWindow, totalOf } from "@/lib/paginate";
import { fmtDate } from "@/lib/format";
import { isGlobalRole, isTeaching } from "@/lib/roles";
import { termsFor } from "@/lib/term-dates-db";

export default async function TeachingPlansPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("teachingPlans");
  const sp = await searchParams;
  const [centers, classes, session] = await Promise.all([
    centersForUser(user), listClasses(), currentSession(),
  ]);
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;

  const centerId = resolveCenterId(user, sp.center);
  const params: unknown[] = [session.id];
  let where = "";
  if (centerId) { params.push(centerId); where += ` AND p.center_id = $${params.length}`; }
  if (sp.class) { params.push(Number(sp.class)); where += ` AND p.class_level_id = $${params.length}`; }
  if (isTeaching(user.role)) { params.push(user.uid); where += ` AND p.teacher_id = $${params.length}`; }
  if (sp.status) { params.push(sp.status); where += ` AND p.status = $${params.length}`; }

  const pg = pageFrom(sp);
  params.push(pg.size, pg.offset);

  const plans = await query<{
    id: number; title: string; subject: string | null; class_name: string;
    teacher: string; center_name: string; status: string; submitted_at: string | null;
    total: string; done: string; starts_on: string | null; ends_on: string | null;
    total_rows: string;
  }>(
    `SELECT count(*) OVER () AS total_rows,
            p.id, p.title, p.subject, cl.name AS class_name, u.name AS teacher,
            ce.name AS center_name, p.status, p.starts_on, p.ends_on, p.submitted_at,
            (SELECT count(*) FROM teaching_plan_topics t WHERE t.plan_id = p.id) AS total,
            (SELECT count(*) FROM teaching_plan_topics t
              WHERE t.plan_id = p.id AND t.status = 'completed') AS done
       FROM teaching_plans p
       JOIN class_levels cl ON cl.id = p.class_level_id
       JOIN users u ON u.id = p.teacher_id AND NOT u.is_test
       JOIN centers ce ON ce.id = p.center_id
      WHERE p.session_id = $1 ${where}
      ORDER BY cl.sequence, p.created_at DESC, p.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  const totalPlans = totalOf(plans);
  const planWin = pageWindow(pg, plans.length, totalPlans);

  const calendar = await termsFor(session);
  const pos = calendar.position;
  const isTeaching_ = pos.phase === "teaching";
  const curTerm  = isTeaching_ ? pos.term    : 0;
  const curMonth = isTeaching_ ? pos.monthNo : 0;
  const curWeek  = isTeaching_ ? pos.weekNo  : 0;

  return (
    <>
      <PageHeader
        title="Teaching plans"
        subtitle={isTeaching(user.role)
          ? pos.phase === "teaching"
            ? `${session.name} · Term ${curTerm} · ${calendar.months[curTerm]?.[curMonth] ?? `Month ${curMonth}`}, Week ${curWeek}`
            : pos.phase === "revision"
            ? `${session.name} · ${pos.label}`
            : `${session.name} · Year end`
          : `Plans across ${centerId ? user.centerName ?? "this centre" : "all centres"} · ${session.name}`}
      />

      {/* ── The syllabus due now, for teachers ── */}
      {isTeaching(user.role) && <TeacherPlan user={user} session={session} />}

      {/* ── Teaching plans list ── */}
      <Filters
        centers={isGlobalRole(user.role) ? centers : []}
        classes={classes}
        current={sp}
        extra={[{ name: "status", label: "All statuses", options: [
          { value: "draft", label: "Draft" },
          { value: "submitted", label: "Submitted" },
        ] }]}
      />

      <Card className="mt-4" pad={false}>
        {plans.length === 0 ? (
          <Empty title="No teaching plans yet"
            hint="Teaching plans are filled in by teachers separately from the syllabus." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Plan</th><th>Class</th><th>Teacher</th>
                  <th>Status</th><th>Progress</th><th>Window</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => {
                  const total = Number(p.total);
                  const pct = total ? (Number(p.done) / total) * 100 : 0;
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/teaching-plans/${p.id}`}
                          className="font-medium hover:text-[var(--brand)]">{p.title}</Link>
                        <div className="text-[12px] text-[var(--muted)]">{p.subject ?? "—"}</div>
                      </td>
                      <td className="text-[var(--muted)]">{p.class_name}</td>
                      <td className="text-[var(--muted)]">{p.teacher}</td>
                      <td>
                        {p.status === "draft"
                          ? <Badge tone="warn">Draft</Badge>
                          : <Badge tone="ok">Submitted</Badge>}
                      </td>
                      <td>
                        {total === 0
                          ? <Badge tone="mute">No topics</Badge>
                          : <div className="flex items-center gap-2">
                              <Meter value={pct} />
                              <span className="whitespace-nowrap text-[12px] text-[var(--muted)]">
                                {p.done}/{p.total}
                              </span>
                            </div>}
                      </td>
                      <td className="whitespace-nowrap text-[13px] text-[var(--muted)]">
                        {p.starts_on ? fmtDate(p.starts_on) : "—"}
                        {p.ends_on ? ` – ${fmtDate(p.ends_on)}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={pg.page} pages={planWin.pages} first={planWin.first}
          last={planWin.last} total={totalPlans} unit="plan" />
      </Card>
    </>
  );
}
