import Link from "next/link";
import { listRequests } from "@/lib/promotion-requests";
import { allowedCenterIds } from "@/lib/auth";
import { redirect } from "next/navigation";
import { requireUser, effectiveTeacherIds } from "@/lib/auth";
import { query, one } from "@/lib/db";
import { currentSession, resolveCenterId } from "@/lib/queries";
import { Alert, Avatar, Badge, Card, Empty, StatCard } from "@/components/ui";
import { fmtDate, fullName, today } from "@/lib/format";
import { eventsBetween } from "@/lib/calendar";
import { EVENT_LABEL, EVENT_TONE } from "@/lib/calendar-meta";
import { isGlobalRole, isTeaching, canAdmitStudents, can } from "@/lib/roles";
import { counsellingLoad, strugglingStudents } from "@/lib/statistics";
import { standings } from "@/lib/audits";
import { awayToday, pendingLeaveCount, staffToday } from "@/lib/leave";
import { LEAVE_LABEL } from "@/lib/leave-meta";
import DailyByCentre, { type CentreDay } from "./DailyByCentre";
import AuditStanding from "./AuditStanding";
import { getT } from "@/lib/i18n";
import { engagementLabel, modeLabel, parentLabel } from "@/lib/ptm-meta";
import RecoveredMark from "@/components/Recovered";

const ENGAGEMENT_TONE: Record<string, string> = {
  attentive: "ok", neutral: "warn", resistant: "bad",
};

export default async function Dashboard({
  searchParams,
}: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { denied } = await searchParams;
  // Nothing on this page is a sports teacher's — their day starts at the games.
  if (user.role === "sports_teacher") redirect(denied ? "/sports?denied=1" : "/sports");
  if (user.role === "computer_teacher") redirect(denied ? "/computer?denied=1" : "/computer");
  // A rider's one screen is their check-in.
  if (user.role === "rider") redirect("/my-attendance");
  const session = await currentSession();
  const centerId = resolveCenterId(user, null);
  const scope = centerId ? " AND center_id = $2" : "";
  const p = (extra: unknown[] = []) => (centerId ? [...extra, centerId] : extra);
  // for PTM and follow-up figures, which carry over from one session to the next
  const anyScope = centerId ? " AND center_id = $1" : "";

  if (!session) {
    return (
      <Alert kind="warn">
        No academic session is marked as current.{" "}
        {isGlobalRole(user.role)
          ? <Link className="underline" href="/manage/sessions">Create one to get started.</Link>
          : "Ask your administrator to open the new session."}
      </Alert>
    );
  }

  // The mentor's two standing questions: who is behind, and who is waiting.
  // Administrators watch the same numbers, so they load for them too.
  const watchesSupport = user.role === "mentor" || isGlobalRole(user.role)
    || user.role === "center_manager";
  // Every query below is started at once and awaited together. The database
  // is a long way from the server, so a dozen questions asked one after
  // another cost a dozen round trips; asked together they cost about one.
  type Support = [
    Awaited<ReturnType<typeof strugglingStudents>>,
    Awaited<ReturnType<typeof counsellingLoad>> | null,
  ];
  const supportP = (async (): Promise<Support> => watchesSupport
    ? await Promise.all([
        strugglingStudents(session.id, centerId, 8),
        counsellingLoad(centerId),
      ])
    : [[], null])();

  // Where the auditor left this centre, and what it still owes. Shown to
  // everyone who can act on it — the manager and teachers who do the work, and
  // the administrators watching every centre.
  const auditP = (async () => can(user.role, "auditReports")
    ? await standings(isGlobalRole(user.role) ? null : user.centerId)
    : [])();

  // Children on the roll: an active enrolment AND an active child. Counting the
  // enrolment alone took in children marked inactive or dropped whose
  // enrolment had never been closed, and the total ran well above the roll.
  const studentsP = query<{ n: string; m: string; e: string }>(
    `SELECT count(*) AS n,
            count(*) FILTER (WHERE e.section = 'M') AS m,
            count(*) FILTER (WHERE e.section = 'E') AS e
       FROM enrollments e JOIN students s ON s.id = e.student_id AND s.status = 'active'
      WHERE e.session_id = $1 AND e.status = 'active'${centerId ? " AND e.center_id = $2" : ""}`,
    p([session.id]),
  );
  const ptmsP = query<{ n: string }>(
    `SELECT count(*) AS n FROM ptm_interactions
      WHERE date_trunc('month', interaction_date) = date_trunc('month', CURRENT_DATE)
        ${anyScope}`,
    p(),
  );
  const followUpsP = query<{
    overdue: string; due_today: string; this_week: string; pending: string;
  }>(
    `SELECT count(*) FILTER (WHERE follow_up_date < CURRENT_DATE)  AS overdue,
            count(*) FILTER (WHERE follow_up_date = CURRENT_DATE)  AS due_today,
            count(*) FILTER (WHERE follow_up_date > CURRENT_DATE
                               AND follow_up_date <= CURRENT_DATE + INTERVAL '7 days') AS this_week,
            count(*) AS pending
       FROM ptm_interactions
      WHERE follow_up_required AND follow_up_status = 'pending'${anyScope}`,
    p(),
  );
  // Only children still on the roll are counted, the same population as the
  // roll itself — a child marked present in the morning and taken off the roll
  // in the afternoon keeps their record, but no longer adds to today's figure.
  const attTodayP = one<{ present: string; total: string }>(
    `SELECT count(*) FILTER (WHERE a.status IN ('present','late','half_day')) AS present,
            count(*) AS total
       FROM student_attendance a
       JOIN students s ON s.id = a.student_id AND s.status = 'active'
       JOIN enrollments e ON e.student_id = a.student_id AND e.session_id = a.session_id
                         AND e.status = 'active'
      WHERE a.att_date = $1 AND a.session_id = $2
       ${centerId ? "AND a.center_id = $3" : ""}`,
    centerId ? [today(), session.id, centerId] : [today(), session.id],
  );

  const recentP = query<{
    id: number; first_name: string; last_name: string | null; enrollment_no: string;
    interaction_date: string; parent_present: string; engagement: string; mentor: string | null;
  }>(
    `SELECT i.id, s.first_name, s.last_name, s.enrollment_no, i.interaction_date,
            i.parent_present, i.engagement, u.name AS mentor
       FROM ptm_interactions i
       JOIN students s ON s.id = i.student_id
       LEFT JOIN users u ON u.id = i.mentor_id
      ${centerId ? "WHERE i.center_id = $1" : ""}
      ORDER BY i.interaction_date DESC, i.id DESC LIMIT 5`,
    p(),
  );

  const upcomingP = query<{
    id: number; first_name: string; last_name: string | null;
    follow_up_date: string; follow_up_mode: string | null;
  }>(
    `SELECT i.id, s.first_name, s.last_name, i.follow_up_date, i.follow_up_mode
       FROM ptm_interactions i JOIN students s ON s.id = i.student_id
      WHERE i.follow_up_required AND i.follow_up_status = 'pending'
        ${centerId ? "AND i.center_id = $1" : ""}
      ORDER BY i.follow_up_date NULLS LAST LIMIT 6`,
    p(),
  );

  const upcomingEventsP = eventsBetween(
    today(), `${Number(today().slice(0, 4)) + 1}-12-31`, centerId).then((e) => e.slice(0, 5));

  // The administrator's first question each morning is which centres have not
  // marked their register, so answer it before anything else on the page. The
  // day shown is the last one with any register at all, so a quiet early
  // morning does not read as though every centre had failed to mark.
  const wantsDaily = user.role === "super_admin" || user.role === "admin";
  // parent meetings in the diary from today on, at every centre
  const ptmDiaryP = wantsDaily
    ? query<{
        id: number; title: string; meeting_date: string; start_time: string | null; end_time: string | null;
        center_name: string; class_name: string | null; recorded: string; total: string;
      }>(
        `SELECT m.id, m.title, m.meeting_date, m.start_time, m.end_time,
                ce.name AS center_name, cl.name AS class_name, count(*) OVER () AS total,
                (SELECT count(*) FROM ptm_interactions i WHERE i.meeting_id = m.id) AS recorded
           FROM ptm_meetings m
           JOIN centers ce ON ce.id = m.center_id
           LEFT JOIN class_levels cl ON cl.id = m.class_level_id
          WHERE m.meeting_date >= $1 AND m.status IN ('scheduled','ongoing')
          ORDER BY m.meeting_date, m.start_time, ce.code LIMIT 10`,
        [today()])
    : Promise.resolve([]);
  const dailyDayP = (async () => wantsDaily
    ? (await one<{ d: string }>(
        `SELECT max(att_date) AS d FROM student_attendance WHERE session_id = $1`,
        [session.id]))?.d ?? today()
    : today())();

  const dailyP: Promise<CentreDay[]> = (async () => wantsDaily
    ? await query<CentreDay>(
        `SELECT ce.id AS center_id, ce.name AS center_name, ce.code AS center_code,
                (SELECT count(*) FROM enrollments e
                   JOIN students s ON s.id = e.student_id
                  WHERE e.center_id = ce.id AND e.session_id = $1
                    AND e.status = 'active' AND s.status = 'active'
                    AND e.enrolled_on <= $2::date)                        AS roll,
                (SELECT count(*) FROM enrollments e
                   JOIN students s ON s.id = e.student_id
                  WHERE e.center_id = ce.id AND e.session_id = $1
                    AND e.status = 'active' AND s.status = 'active'
                    AND e.enrolled_on <= $2::date AND e.section = 'M')    AS roll_m,
                (SELECT count(*) FROM enrollments e
                   JOIN students s ON s.id = e.student_id
                  WHERE e.center_id = ce.id AND e.session_id = $1
                    AND e.status = 'active' AND s.status = 'active'
                    AND e.enrolled_on <= $2::date AND e.section = 'E')    AS roll_e,
                count(a.*) FILTER (WHERE a.att_date = $2::date)           AS marked,
                count(a.*) FILTER (WHERE a.att_date = $2::date
                                     AND a.status IN ('present','late','half_day')) AS present,
                count(a.*) FILTER (WHERE a.att_date = $2::date
                                     AND a.status = 'absent')             AS absent,
                (SELECT count(*) FROM users u
                  WHERE u.center_id = ce.id AND u.is_active AND NOT u.is_test
                    AND u.role IN ('teacher','center_manager'))           AS staff,
                (SELECT count(*) FROM staff_attendance sa
                  WHERE sa.center_id = ce.id AND sa.att_date = $2::date
                    AND sa.status IN ('present','late','half_day'))       AS staff_in,
                (SELECT count(*) FROM staff_attendance sa
                  WHERE sa.center_id = ce.id AND sa.att_date = $2::date
                    AND sa.status = 'late')                               AS staff_late
           FROM centers ce
           LEFT JOIN student_attendance a
                  ON a.center_id = ce.id AND a.session_id = $1 AND a.att_date = $2::date
                 -- counted against the roll, so only children still on it
                 AND EXISTS (SELECT 1 FROM enrollments e JOIN students s ON s.id = e.student_id
                              WHERE e.student_id = a.student_id AND e.session_id = $1
                                AND e.status = 'active' AND s.status = 'active')
          WHERE ce.is_active
          GROUP BY ce.id, ce.name, ce.code
          ORDER BY ce.code`,
        [session.id, await dailyDayP])
    : [])();

  // Who is meant to be at a centre today and is not, and whether anybody was
  // put in for them. Administrators only: a teacher sees their own leave page.
  const staffP = (async () => wantsDaily
    ? await Promise.all([staffToday(centerId), awayToday(centerId), pendingLeaveCount(centerId)])
    : [null, [], 0] as const)();

  // Every child on the books by status — the whole record, not just this
  // session's roll — for whoever can read the student list.
  const byStatusP = can(user.role, "students")
    ? query<{ status: string; n: number }>(
        `SELECT status, count(*)::int AS n FROM students
          ${centerId ? "WHERE center_id = $1" : ""} GROUP BY status`,
        centerId ? [centerId] : [])
    : Promise.resolve([] as { status: string; n: number }[]);

  const [
    [behind, counselling], audit, [students], [ptms], [followUps], attToday, recent,
    upcoming, upcomingEvents, dailyDay, daily, [staff, away, leaveWaiting], byStatus, ptmDiary,
  ] = await Promise.all([
    supportP, auditP, studentsP, ptmsP, followUpsP, attTodayP, recentP,
    upcomingP, upcomingEventsP, dailyDayP, dailyP, staffP, byStatusP, ptmDiaryP,
  ]);
  const countOf = (st: string) => byStatus.find((b) => b.status === st)?.n ?? 0;
  const totalStudents = byStatus.reduce((n, b) => n + b.n, 0);

  const hour = new Date().getHours();
  // a teacher's own class: how many children still wait for a promotion decision
  const promo = (isTeaching(user.role)) ? await one<{ total: string; undecided: string }>(
    `SELECT count(*) AS total,
            sum(CASE WHEN e.promotion_marked_at IS NULL THEN 1 ELSE 0 END) AS undecided
       FROM enrollments e JOIN students s ON s.id = e.student_id
      WHERE e.session_id = $1 AND e.status = 'active' AND s.status = 'active'
        AND EXISTS (SELECT 1 FROM teacher_classes tc
                     WHERE tc.user_id = ANY($2::bigint[]) AND tc.session_id = e.session_id
                       AND tc.class_level_id = e.class_level_id
                       AND ${user.extraCenterIds.length > 0 ? "e.center_id = $3" : "tc.center_id = e.center_id"})`,
    [session.id, effectiveTeacherIds(user),
      ...(user.extraCenterIds.length > 0 ? [user.centerId] : [])]) : null;

  const t = await getT();
  const greeting = hour < 12 ? t("Good morning")
    : hour < 17 ? t("Good afternoon") : t("Good evening");
  const attPct = Number(attToday?.total ?? 0) > 0
    ? Math.round((Number(attToday!.present) / Number(attToday!.total)) * 100) : null;

  const waitingRequests = ["center_manager", "admin", "super_admin"].includes(user.role)
    ? await listRequests(allowedCenterIds(user), true) : [];

  return (
    <>
      {denied && <div className="mb-5"><Alert kind="bad">You don’t have access to that page.</Alert></div>}

      {(Number(followUps.overdue) > 0 || Number(followUps.due_today) > 0) && (
        <div className="mb-5">
          <Alert kind={Number(followUps.overdue) > 0 ? "bad" : "warn"}>
            {Number(followUps.overdue) > 0 && (
              <>
                <strong>{followUps.overdue}</strong> follow-up
                {Number(followUps.overdue) === 1 ? " is" : "s are"} past the date promised to the parent
                {Number(followUps.due_today) > 0 && ", and "}
              </>
            )}
            {Number(followUps.due_today) > 0 && (
              <>
                <strong>{followUps.due_today}</strong> {Number(followUps.overdue) > 0 ? "" : "follow-up"}
                {Number(followUps.due_today) === 1 ? " is" : "s are"} due today
              </>
            )}
            .{" "}
            <Link href="/follow-ups" className="font-medium underline">Open follow-ups</Link>
          </Alert>
        </div>
      )}

      <AuditStanding rows={audit} everyCentre={isGlobalRole(user.role)} t={t} />

      <div className="mb-6">
        <div className="label-cap">{greeting}</div>
        <h1 className="mt-1.5 text-[26px] font-semibold tracking-[-0.02em]">{user.name}</h1>
        <p className="mt-0.5 text-[13px] text-[var(--muted)]">
          {user.centerName ?? t("All centres")} · {t("Session {s}", { s: session.name })}
        </p>
      </div>

      {waitingRequests.length > 0 && (
        <Link href="/promotion/requests" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#fedf89] bg-[#fffaeb] px-4 py-3 transition hover:-translate-y-0.5">
          <div>
            <div className="text-[14px] font-semibold">Promotion requests</div>
            <div className="text-[13px] text-[#b54708]">
              {waitingRequests.length === 1
                ? "1 child is waiting for your approval to move up a class"
                : `${waitingRequests.length} children are waiting for your approval to move up a class`}
            </div>
          </div>
          <span className="btn btn-primary">Review</span>
        </Link>
      )}

      {promo && Number(promo.total) > 0 && (
        <Link href="/promotion" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-white px-4 py-3 transition hover:-translate-y-0.5">
          <div>
            <div className="text-[14px] font-semibold">{t("Promote my class")}</div>
            <div className="text-[13px] text-[var(--muted)]">
              {Number(promo.undecided) > 0
                ? t("{n} of {total} children are waiting for your promotion decision",
                    { n: promo.undecided, total: promo.total })
                : t("You have decided for all {total} children", { total: promo.total })}
            </div>
          </div>
          <span className="btn btn-primary">{t("Promote several at once")}</span>
        </Link>
      )}

      {byStatus.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: t("Total students"), value: totalStudents, href: "/students", hint: t("on the books") },
            { label: t("Active"), value: countOf("active"), href: "/students?status=active", hint: t("on the roll"), tone: "ok" as const },
            { label: t("Inactive"), value: countOf("inactive"), href: "/students?status=inactive", hint: t("not attending") },
            { label: t("Suspended"), value: countOf("suspended"), href: "/students?status=suspended", hint: t("may come back"), tone: "warn" as const },
            { label: t("Dropped"), value: countOf("dropped"), href: "/students?status=dropped", hint: t("left for good"), tone: "bad" as const },
            { label: t("Passed out"), value: countOf("graduated"), href: "/students?status=graduated", hint: t("to formal school") },
          ].map((c) => (
            <Link key={c.label} href={c.href} className="block transition hover:-translate-y-0.5">
              <StatCard label={c.label} value={c.value} hint={c.hint} tone={c.tone} />
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("Enrolled this session")} value={students.n}
          hint={wantsDaily
            ? `${t("Section {s}", { s: "M" })} ${students.m} · ${t("Section {s}", { s: "E" })} ${students.e}`
            : t("enrolled this session")} />
        <StatCard label={t("Attendance today")} value={attPct === null ? "—" : `${attPct}%`}
          hint={attToday && Number(attToday.total) > 0
            ? t("{n} of {total} marked", { n: attToday.present, total: attToday.total })
            : t("not marked yet")}
          tone={attPct !== null && attPct < 70 ? "warn" : "default"} />
        <StatCard label={t("PTMs this month")} value={ptms.n}
          hint={new Date().toLocaleString("en-IN", { month: "long", year: "numeric" })} />
        <StatCard
          label={t("Follow-ups")}
          value={followUps.pending}
          hint={
            Number(followUps.overdue) > 0
              ? t("{n} overdue · {d} due today",
                  { n: followUps.overdue, d: followUps.due_today })
              : Number(followUps.due_today) > 0
                ? t("{d} due today · {w} later this week",
                    { d: followUps.due_today, w: followUps.this_week })
                : Number(followUps.this_week) > 0
                  ? t("{w} due this week", { w: followUps.this_week })
                  : t("nothing pending")
          }
          tone={
            Number(followUps.overdue) > 0
              ? "bad"
              : Number(followUps.due_today) > 0
                ? "warn"
                : "default"
          }
        />
        {watchesSupport && counselling && Number(counselling.open) > 0 && (
          <StatCard
            label={t("Counselling")}
            value={counselling.open}
            hint={Number(counselling.urgent) > 0
              ? t("{n} urgent · {w} not picked up",
                  { n: counselling.urgent, w: counselling.waiting })
              : t("{w} not picked up yet", { w: counselling.waiting })}
            tone={Number(counselling.urgent) > 0 ? "bad"
              : Number(counselling.waiting) > 0 ? "warn" : "default"} />
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <Link href="/ptm/meetings" className="btn btn-primary">{t("Scheduled PTMs")}</Link>
        <Link href="/ptm" className="btn btn-ghost">{t("View Interaction History")}</Link>
        {can(user.role, "attendance") && (
          <Link href="/attendance" className="btn btn-ghost">{t("Mark student attendance")}</Link>
        )}
        {!isGlobalRole(user.role) && (
          <Link href="/my-attendance" className="btn btn-ghost">{t("My check-in")}</Link>
        )}
        {canAdmitStudents(user.role) && (
          <Link href="/students/new" className="btn btn-ghost">{t("Add student")}</Link>
        )}
      </div>

      {wantsDaily && (
        <>
          <div className="label-cap mb-2.5 mt-6">
            PTMs today and upcoming
            {Number(ptmDiary[0]?.total ?? 0) > ptmDiary.length && ` · next ${ptmDiary.length} of ${ptmDiary[0].total}`}
          </div>
          <Card pad={false}>
            {ptmDiary.length === 0 ? (
              <Empty title="No PTM scheduled for today or later"
                hint="A PTM appears here once it is scheduled."
                action={<Link href="/ptm/meetings" className="btn btn-primary btn-sm">Schedule a PTM</Link>} />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>Date</th><th>Time</th><th>Centre</th><th>Class</th><th>Title</th><th>Recorded</th></tr>
                  </thead>
                  <tbody>
                    {ptmDiary.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap font-medium">
                          {String(m.meeting_date).slice(0, 10) === today()
                            ? <Badge tone="warn">Today</Badge> : fmtDate(m.meeting_date)}
                        </td>
                        <td className="whitespace-nowrap">
                          {m.start_time ? `${m.start_time.slice(0, 5)}${m.end_time ? `–${m.end_time.slice(0, 5)}` : ""}` : "—"}
                        </td>
                        <td>{m.center_name}</td>
                        <td>{m.class_name ?? "All classes"}</td>
                        <td><Link href="/ptm/meetings" className="hover:text-[var(--brand)]">{m.title}</Link></td>
                        <td className="tabular-nums">{m.recorded}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {wantsDaily && (
        <div className="mt-6">
          <DailyByCentre day={dailyDay} rows={daily} />
        </div>
      )}


      {wantsDaily && staff && (
        <>
          <div className="label-cap mb-2.5 mt-6">Staff today</div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Teachers" value={staff.teachers}
              hint={`${staff.managers} centre manager${staff.managers === 1 ? "" : "s"} · ${staff.backups} backup`} />
            <StatCard label="Checked in today"
              value={`${staff.checkedIn} of ${staff.teachers + staff.managers}`}
              hint={staff.checkedIn === staff.teachers + staff.managers
                ? "everybody is in" : `${away.length} still to arrive or away`}
              tone={away.length > 0 ? "warn" : "default"} />
            <StatCard label="Absent today" value={away.filter((a) => a.marked).length}
              hint={`${away.filter((a) => a.marked === "leave").length} on approved leave`}
              tone={away.some((a) => a.marked && !a.backup_name) ? "bad" : "default"} />
            <StatCard label="Leave to answer" value={leaveWaiting}
              hint={leaveWaiting ? "waiting on the office" : "nothing waiting"}
              tone={leaveWaiting > 0 ? "warn" : "default"} />
          </div>

          <Card className="mt-4" pad={false}>
            {away.length === 0 ? (
              <Empty title="Every teacher has checked in"
                hint="Nobody is marked absent or on leave today." />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>Not at the centre</th><th>Centre</th><th>Why</th><th>Backup teacher</th></tr>
                  </thead>
                  <tbody>
                    {away.map((a) => (
                      <tr key={a.user_id}>
                        <td className="font-medium">{a.name}</td>
                        <td className="text-[var(--muted)]">{a.center_name ?? "—"}</td>
                        <td>
                          {a.marked === "leave" ? (
                            <Badge tone="mute">
                              On leave{a.leave_type ? ` · ${LEAVE_LABEL[a.leave_type] ?? a.leave_type}` : ""}
                            </Badge>
                          ) : a.marked === "absent" ? (
                            <Badge tone="bad">Marked absent</Badge>
                          ) : (
                            <Badge tone="warn">Not checked in yet</Badge>
                          )}
                        </td>
                        <td>
                          {a.backup_name
                            ? <Badge tone="ok">Yes · {a.backup_name}</Badge>
                            : (
                              <span className="text-[13px] text-[var(--muted)]">
                                No{" "}
                                <Link href="/manage/coverage" className="underline">assign cover</Link>
                              </span>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {upcomingEvents.length > 0 && (
        <>
          <div className="label-cap mb-2.5 mt-6">On the calendar</div>
          <Card pad={false}>
            <ul className="flex flex-wrap">
              {upcomingEvents.map((e) => (
                <li key={`${e.source}-${e.id}`}
                  className="flex min-w-[220px] flex-1 items-center gap-3 border-b border-[#f1f1f6] px-4 py-3 sm:border-b-0 sm:border-r sm:last:border-r-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">{e.title}</div>
                    <div className="truncate text-[12px] text-[var(--muted)]">
                      {fmtDate(e.start_date)}{e.center_name ? ` · ${e.center_name}` : " · All centres"}
                    </div>
                  </div>
                  <Badge tone={EVENT_TONE[e.event_type]}>
                    {EVENT_LABEL[e.event_type] ?? e.event_type}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {watchesSupport && behind.length > 0 && (
        <>
          <div className="label-cap mb-2.5 mt-6">
            {t("Falling behind in tests — worth a parent meeting")}
          </div>
          <Card pad={false}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("Student")}</th><th>{t("Class")}</th>
                    {!centerId && <th>{t("Centre")}</th>}
                    <th>{t("Scored")}</th><th>{t("Needed to pass")}</th>
                    <th>{t("Last PTM")}</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {behind.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link href={`/students/${b.id}`}
                          className="font-medium hover:text-[var(--brand)]">
                          {b.student}
                        </Link>
                        <RecoveredMark id={b.id} />
                        {b.flagged && (
                          <Badge tone="warn">{t("Counselling open")}</Badge>
                        )}
                      </td>
                      <td className="text-[var(--muted)]">
                        {b.class_name ? t(b.class_name) : "—"}
                      </td>
                      {!centerId && <td className="text-[var(--muted)]">{b.center_name}</td>}
                      <td className="whitespace-nowrap tabular-nums">
                        {Math.round(Number(b.obtained))}
                        <span className="text-[var(--faint)]"> / {Math.round(Number(b.max_marks))}</span>
                        <span className="ml-1.5 text-[var(--bad)]">{b.pct}%</span>
                      </td>
                      <td className="tabular-nums text-[var(--muted)]">
                        {Math.round(Number(b.pass_mark))}
                      </td>
                      <td className="whitespace-nowrap text-[var(--muted)]">
                        {b.last_ptm ? fmtDate(b.last_ptm) : t("never")}
                      </td>
                      <td className="text-right">
                        <Link href={`/ptm/new?student=${b.id}`} className="btn btn-ghost btn-sm">
                          {t("Arrange PTM")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div>
          <div className="label-cap mb-2.5">{t("Recent interactions")}</div>
          <Card pad={false}>
            {recent.length === 0
              ? <Empty title={t("No interactions yet")}
                  hint={t("Parent-teacher conversations you record will show up here.")}
                  action={<Link href="/ptm/meetings" className="btn btn-primary btn-sm">{t("Scheduled PTMs")}</Link>} />
              : <ul>
                  {recent.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 border-b border-[#f1f1f6] px-4 py-3 last:border-0">
                      <Avatar name={fullName(r)} size={32} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/ptm/${r.id}`} className="block truncate text-[14px] font-medium hover:text-[var(--brand)]">
                          {fullName(r)}
                        </Link>
                        <div className="truncate text-[12px] text-[var(--muted)]">
                          {fmtDate(r.interaction_date)} · {t(parentLabel(r.parent_present))}
                        </div>
                      </div>
                      <Badge tone={ENGAGEMENT_TONE[r.engagement]}>
                        {t(engagementLabel(r.engagement))}
                      </Badge>
                    </li>
                  ))}
                </ul>}
          </Card>
        </div>

        <div>
          <div className="label-cap mb-2.5">{t("Upcoming follow-ups")}</div>
          <Card pad={false}>
            {upcoming.length === 0
              ? <Empty title={t("Nothing pending")}
                  hint={t("Follow-ups you flag during a PTM appear here.")} />
              : <ul>
                  {upcoming.map((f) => {
                    const due = f.follow_up_date ? f.follow_up_date.slice(0, 10) : null;
                    const overdue = due !== null && due < today();
                    const dueToday = due === today();
                    return (
                      <li key={f.id} className="flex items-center gap-3 border-b border-[#f1f1f6] px-4 py-3 last:border-0">
                        <span className="h-1.5 w-1.5 flex-none rounded-full"
                          style={{ background: overdue ? "var(--bad)" : dueToday ? "var(--warn)" : "var(--brand)" }} />
                        <div className="min-w-0 flex-1">
                          <Link href={`/ptm/${f.id}`} className="block truncate text-[14px] font-medium hover:text-[var(--brand)]">
                            {fullName(f)}
                          </Link>
                          <div className="text-[12px] text-[var(--muted)]">
                            {t(f.follow_up_mode
                              ? modeLabel(f.follow_up_mode) : "follow-up")}
                          </div>
                        </div>
                        <span className="flex flex-none items-center gap-2">
                          {overdue && <Badge tone="bad">{t("Overdue")}</Badge>}
                          {dueToday && <Badge tone="warn">{t("Today")}</Badge>}
                          <span className={`text-[13px] ${
                            overdue ? "text-[var(--bad)]" : dueToday ? "text-[var(--warn)]" : "text-[var(--muted)]"}`}>
                            {fmtDate(f.follow_up_date)}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>}
          </Card>
        </div>
      </div>
    </>
  );
}
