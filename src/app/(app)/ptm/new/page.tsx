import { canTouchCenter, requireFeature } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { centersForUser, currentSession, resolveCenterId } from "@/lib/queries";
import { Alert, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import InteractionForm from "./InteractionForm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { nextInQueue, ptmQueue } from "@/lib/ptm-queue";
import { getT } from "@/lib/i18n";

export default async function NewInteractionPage({
  searchParams,
}: { searchParams: Promise<{ student?: string; meeting?: string; saved?: string }> }) {
  const user = await requireFeature("ptm");
  const t = await getT();
  const { student, meeting: meetingParam, saved } = await searchParams;
  const session = await currentSession();
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;

  const centers = await centersForUser(user);

  // Recording starts from a scheduled PTM: it fixes the centre (and the class,
  // when the PTM is for one), so the mentor never picks them again.
  const lockedMeeting = meetingParam
    ? await one<{ id: number; title: string; meeting_date: string; center_id: number;
        center_name: string; class_level_id: number | null }>(
        `SELECT m.id, m.title, m.meeting_date, m.center_id, ce.name AS center_name,
                m.class_level_id
           FROM ptm_meetings m JOIN centers ce ON ce.id = m.center_id
          WHERE m.id = $1 AND m.session_id = $2 AND m.status <> 'cancelled'`,
        [Number(meetingParam), session.id])
    : null;
  if (lockedMeeting && !canTouchCenter(user, lockedMeeting.center_id))
    return <Alert kind="warn">That PTM belongs to another centre.</Alert>;
  const centerId = lockedMeeting ? lockedMeeting.center_id : resolveCenterId(user, null);

  // working through one PTM: who is done, who is on screen, who comes after
  const queue = lockedMeeting ? await ptmQueue(lockedMeeting.id, session.id) : null;
  const chosen = student ? Number(student) : null;
  if (queue && !chosen) {
    // put the child in the address: saving refreshes this page, and if it picked
    // "the first one left" again it would swap the form out before it could move on
    const first = nextInQueue(queue.students, null);
    if (first) redirect(`/ptm/new?meeting=${queue.id}&student=${first.id}`);
    if (queue.students.length > 0) redirect(`/ptm/next?meeting=${queue.id}`);
  }
  const after = queue ? nextInQueue(queue.students, chosen) : null;
  const recordedCount = queue?.students.filter((s) => s.recorded).length ?? 0;
  const justSaved = queue && Number(saved)
    ? await one<{ id: number; name: string }>(
        `SELECT i.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name
           FROM ptm_interactions i JOIN students s ON s.id = i.student_id
          WHERE i.id = $1 AND i.meeting_id = $2`, [Number(saved), queue.id])
    : null;
  const params: unknown[] = [session.id];
  let scope = "";
  if (centerId) { params.push(centerId); scope = ` AND s.center_id = $${params.length}`; }
  if (lockedMeeting?.class_level_id) {
    params.push(lockedMeeting.class_level_id);
    scope += ` AND e.class_level_id = $${params.length}`;
  }

  const students = await query<{
    id: number; first_name: string; last_name: string | null; enrollment_no: string;
    center_id: number; class_name: string | null;
  }>(
    `SELECT s.id, s.first_name, s.last_name, s.enrollment_no, s.center_id,
            cl.name AS class_name
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.session_id = $1
       LEFT JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE s.status = 'active' ${scope}
      ORDER BY s.first_name`,
    params,
  );

  // who a follow-up can be handed to, and who can be named as the mentor
  const mentors = await query<{ id: number; name: string }>(
    `SELECT u.id, u.name FROM users u
      WHERE u.is_active AND NOT u.is_test AND u.role <> 'super_admin'
        ${centerId ? "AND (u.center_id = $1 OR u.center_id IS NULL)" : ""}
      ORDER BY u.name`,
    centerId ? [centerId] : [],
  );

  const meetings = await query<{ id: number; title: string; meeting_date: string }>(
    `SELECT id, title, meeting_date FROM ptm_meetings
      WHERE session_id = $1 AND status IN ('scheduled','ongoing') ${
        centerId ? `AND center_id = $2` : ""}
      ORDER BY meeting_date DESC LIMIT 20`,
    centerId ? [session.id, centerId] : [session.id],
  );

  return (
    <>
      <PageHeader title={t("PTM Mentor Interaction")}
        subtitle={`Session ${session.name}`}
        back={{ href: "/ptm/meetings", label: "Scheduled PTMs" }} />
      {justSaved && (
        <div className="mb-4">
          <Alert kind="ok">
            {t("Interaction recorded.")} <strong>{justSaved.name}</strong>{" · "}
            <Link href={`/ptm/${justSaved.id}`} className="underline">{t("View")}</Link>
          </Alert>
        </div>
      )}

      {queue && (
        <div className="card card-pad mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">
              {queue.center_name} · {t("{n} of {total} recorded", { n: recordedCount, total: queue.students.length })}
            </p>
            <p className="text-[13px] text-[var(--muted)]">
              {t("After you save, the next student opens by itself.")}
              {after ? ` ${t("Next: {name}", { name: after.name })}` : ""}
            </p>
          </div>
          {after && (
            <Link href={`/ptm/new?meeting=${queue.id}&student=${after.id}`} className="btn btn-ghost btn-sm">
              {t("Skip to next student")}
            </Link>
          )}
          <Link href={`/ptm/next?meeting=${queue.id}`} className="btn btn-ghost btn-sm">{t("Choose another centre")}</Link>
        </div>
      )}

      <InteractionForm
        // a new, empty form for each child
        key={`${lockedMeeting?.id ?? 0}-${chosen ?? 0}-${saved ?? ""}`}
        students={students.map((s) => ({
          id: s.id,
          name: `${s.first_name} ${s.last_name ?? ""}`.replace(/\s+/g, " ").trim()
            + (queue?.students.some((q) => q.id === s.id && q.recorded) ? "  ✓" : ""),
          enrollmentNo: s.enrollment_no,
          centerId: s.center_id,
          className: s.class_name,
        }))}
        centers={centers}
        mentors={mentors}
        lockedMeeting={lockedMeeting ? {
          id: lockedMeeting.id, centerId: lockedMeeting.center_id,
          centerName: lockedMeeting.center_name,
          label: `${lockedMeeting.title} — ${fmtDate(lockedMeeting.meeting_date)}`,
        } : null}
        defaultStudentId={chosen}
        meetings={meetings.map((m) => ({ id: m.id, label: `${m.title} — ${fmtDate(m.meeting_date)}` }))}
      />
    </>
  );
}
