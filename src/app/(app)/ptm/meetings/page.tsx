import Link from "next/link";
import { requireFeature } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, currentSession, listClasses, resolveCenterId } from "@/lib/queries";
import { Alert, Badge, Card, Empty, PageHeader } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";
import ScheduleForm from "./ScheduleForm";
import RescheduleMeetingForm from "./RescheduleMeetingForm";
import { isGlobalRole, isTeaching } from "@/lib/roles";
import { getT } from "@/lib/i18n";

export default async function MeetingsPage() {
  const user = await requireFeature("ptm");
  const t = await getT();
  const [centers, classes, session] = await Promise.all([
    centersForUser(user), listClasses(), currentSession(),
  ]);
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;
  const centerId = resolveCenterId(user, null);

  const meetings = await query<{
    id: number; title: string; meeting_date: string; start_time: string | null;
    end_time: string | null; mode: string; status: string; class_name: string | null;
    center_name: string; recorded: string;
  }>(
    `SELECT m.id, m.title, m.meeting_date, m.start_time, m.end_time, m.mode, m.status,
            cl.name AS class_name, ce.name AS center_name,
            (SELECT count(*) FROM ptm_interactions i WHERE i.meeting_id = m.id) AS recorded
       FROM ptm_meetings m
       JOIN centers ce ON ce.id = m.center_id
       LEFT JOIN class_levels cl ON cl.id = m.class_level_id
      -- every session: a PTM booked before the year changed is still to be held
      WHERE 1 = 1 ${centerId ? "AND m.center_id = $1" : ""}
      -- the ones still taking records first, today's at the very top
      ORDER BY CASE WHEN m.status IN ('scheduled','ongoing') THEN 0 ELSE 1 END,
               CASE WHEN m.meeting_date = CURRENT_DATE THEN 0 ELSE 1 END,
               m.meeting_date DESC, m.id DESC`,
    centerId ? [centerId] : [],
  );

  return (
    <>
      <PageHeader title={t("Scheduled PTMs")} subtitle={`Session ${session.name}`}
        back={{ href: "/ptm", label: "PTM interactions" }} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card pad={false}>
            {meetings.length === 0 ? (
              <Empty title={t("No PTMs scheduled")}
                hint={t("Schedule a PTM day so mentors can log each parent conversation against it.")} />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>{t("Date")}</th><th>{t("Title")}</th><th>{t("Class")}</th>
                      {!centerId && <th>{t("Centre")}</th>}
                      <th>{t("Recorded")}</th><th>{t("Status")}</th></tr>
                  </thead>
                  <tbody>
                    {meetings.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap font-medium">
                          {fmtDate(m.meeting_date)}
                          {m.start_time && (
                            <div className="text-[12px] font-normal text-[var(--muted)]">
                              {m.start_time.slice(0, 5)}{m.end_time ? `–${m.end_time.slice(0, 5)}` : ""}
                            </div>
                          )}
                          {!isTeaching(user.role) && m.status === "scheduled" && (
                            <RescheduleMeetingForm
                              meetingId={m.id}
                              currentDate={m.meeting_date}
                              currentStart={m.start_time}
                              currentEnd={m.end_time}
                            />
                          )}
                        </td>
                        <td>
                          {m.title}
                          {(m.status === "scheduled" || m.status === "ongoing") && (
                            <div className="mt-1.5">
                              <Link href={`/ptm/new?meeting=${m.id}`} className="btn btn-primary btn-sm">
                                {t("Record PTM interaction")}
                              </Link>
                            </div>
                          )}
                        </td>
                        <td className="text-[var(--muted)]">{m.class_name ?? "All classes"}</td>
                        {!centerId && <td className="text-[var(--muted)]">{m.center_name}</td>}
                        <td className="tabular-nums">{m.recorded}</td>
                        <td>
                          <Badge tone={m.status === "completed" ? "ok" : m.status === "cancelled" ? "bad" : "info"}>
                            {titleCase(m.status)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        {!isTeaching(user.role) && (
          <ScheduleForm centers={centers} classes={classes} showCenter={isGlobalRole(user.role)} />
        )}
      </div>
    </>
  );
}
