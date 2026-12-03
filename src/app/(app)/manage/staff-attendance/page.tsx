import { requireRole } from "@/lib/auth";
import { query } from "@/lib/db";
import { centersForUser, resolveCenterId } from "@/lib/queries";
import { Alert, Avatar, Badge, Card, Empty, PageHeader } from "@/components/ui";
import Filters from "@/components/Filters";
import { fmtDate, minutesToHours, titleCase, today } from "@/lib/format";
import { ROLE_LABEL, type Role, isGlobalRole, isTeaching } from "@/lib/roles";
import Link from "next/link";
import OverrideForm from "./OverrideForm";
import { GPS_ALLOWANCE_MAX_M } from "@/lib/geo";

/** Metres up to a kilometre, then kilometres — 3200 m means nothing at a glance. */
function metres(m: number | null) {
  if (m == null) return "—";
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
}

const TONE: Record<string, string> = {
  present: "ok", late: "warn", absent: "bad", leave: "mute", holiday: "mute",
};

export default async function StaffAttendancePage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireRole("super_admin", "admin", "center_manager");
  if (isTeaching(user.role))
    return <Alert kind="bad">You don’t have access to the staff register.</Alert>;

  const sp = await searchParams;
  const centers = await centersForUser(user);
  const centerId = resolveCenterId(user, sp.center);
  const date = sp.date || today();

  const params: unknown[] = [date];
  let scope = "";
  if (centerId) { params.push(centerId); scope = ` AND u.center_id = $${params.length}`; }

  const rows = await query<{
    user_id: number; name: string; role: Role; center_name: string | null;
    check_in_at: string | null; check_out_at: string | null; worked_minutes: number | null;
    status: string | null; check_in_distance_m: number | null;
    within_geofence: boolean | null; override_by_name: string | null; override_reason: string | null;
    by_hand: boolean | null; away_reason: string | null;
  }>(
    `SELECT u.id AS user_id, u.name, u.role, c.name AS center_name,
            a.check_in_at, a.check_out_at, a.worked_minutes, a.status,
            a.check_in_distance_m, a.within_geofence, o.name AS override_by_name,
            a.override_reason, a.by_hand, a.away_reason
       FROM users u
       LEFT JOIN centers c ON c.id = u.center_id
       LEFT JOIN staff_attendance a ON a.user_id = u.id AND a.att_date = $1
       LEFT JOIN users o ON o.id = a.override_by
      WHERE u.is_active AND NOT u.is_test
        AND u.role IN ('center_manager','teacher','rider') ${scope}
      ORDER BY c.code, u.role, u.name`,
    params,
  );

  // Punches from outside the area in the last week. The same person at the same
  // distance day after day is usually the centre's pin being wrong, not the staff.
  const away = await query<{
    name: string; role: Role; center_name: string; radius_m: number;
    times: number; last_on: string; near: number; far: number;
  }>(
    `SELECT u.name, u.role, c.name AS center_name, c.geofence_radius_m AS radius_m,
            count(*)::int AS times, max(p.att_date)::text AS last_on,
            min(p.check_in_distance_m) AS near, max(p.check_in_distance_m) AS far
       FROM staff_punches p
       JOIN staff_attendance a ON a.id = p.attendance_id
       JOIN users u ON u.id = p.user_id AND NOT u.is_test
       JOIN centers c ON c.id = a.center_id
      WHERE p.att_date > CURRENT_DATE - 7
        AND p.check_in_distance_m > c.geofence_radius_m + LEAST(COALESCE(p.check_in_accuracy_m, 0), $1)
        ${centerId ? "AND a.center_id = $2" : ""}
      GROUP BY u.id, u.name, u.role, c.id, c.name, c.geofence_radius_m
      ORDER BY max(p.att_date) DESC, max(p.check_in_distance_m) DESC`,
    centerId ? [GPS_ALLOWANCE_MAX_M, centerId] : [GPS_ALLOWANCE_MAX_M],
  );

  const staffList = rows.map((r) => ({ id: r.user_id, name: r.name }));
  const present = rows.filter((r) => r.status === "present" || r.status === "late").length;
  const time = (v: string | null) =>
    v ? new Date(v).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "—";

  return (
    <>
      <PageHeader title="Staff attendance"
        subtitle={`${present} of ${rows.length} checked in on ${fmtDate(date)}`} />

      {away.length > 0 && (
        <Card className="mb-4" pad={false}>
          <div className="border-b border-[var(--border)] px-5 py-3">
            <div className="text-[14px] font-semibold">Checked in from outside the area</div>
            <p className="mt-0.5 text-[13px] text-[var(--muted)]">
              The last seven days. These are counted as attendance, with the distance kept. If one
              person is always about the same distance away while at the centre, stand there and
              re-pin it from <Link href="/manage/centers" className="text-[var(--brand)] hover:underline">
              Centres</Link>.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th>Who</th><th>Centre</th><th>Times</th><th>How far away</th><th>Last on</th><th>What it looks like</th></tr>
              </thead>
              <tbody>
                {away.map((f, i) => (
                  <tr key={i}>
                    <td>
                      <div className="font-medium">{f.name}</div>
                      <div className="text-[12px] text-[var(--muted)]">{ROLE_LABEL[f.role]}</div>
                    </td>
                    <td className="text-[var(--muted)]">{f.center_name}</td>
                    <td className="tabular-nums">{f.times}</td>
                    <td className="whitespace-nowrap">
                      {metres(f.near)}{f.far !== f.near ? ` – ${metres(f.far)}` : ""}
                      <div className="text-[12px] text-[var(--muted)]">area is {f.radius_m} m</div>
                    </td>
                    <td className="whitespace-nowrap text-[13px] text-[var(--muted)]">{fmtDate(f.last_on)}</td>
                    <td>
                      {f.near > 2000 ? <Badge tone="bad">Far away, or wrong pin</Badge>
                        : f.near > 300 ? <Badge tone="bad">Away from the centre</Badge>
                          : <Badge tone="warn">Just outside</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Filters
        centers={isGlobalRole(user.role) ? centers : []}
        current={sp}
        extra={[]}
      />
      <div className="mt-3">
        <form className="flex items-end gap-2">
          <label>
            <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Date</span>
            <input className="input" type="date" name="date" defaultValue={date}
              max={today()} />
          </label>
          {sp.center && <input type="hidden" name="center" value={sp.center} />}
          <button className="btn btn-ghost mb-[1px] h-[38px]" type="submit">Show</button>
        </form>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Card pad={false}>
            {rows.length === 0 ? (
              <Empty title="No staff found" hint="Add teachers and managers first." />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>Staff</th><th>In</th><th>Out</th><th>Hours</th><th>Location</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.user_id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={r.name} size={32} />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{r.name}</div>
                              <div className="truncate text-[12px] text-[var(--muted)]">
                                {ROLE_LABEL[r.role]}{r.center_name ? ` · ${r.center_name}` : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>{time(r.check_in_at)}</td>
                        <td>{time(r.check_out_at)}</td>
                        <td>{minutesToHours(r.worked_minutes)}</td>
                        <td className="text-[13px] text-[var(--muted)]">
                          {r.override_by_name
                            ? <Badge tone="warn">Manual · {r.override_by_name}</Badge>
                            : r.by_hand
                            ? <>
                                <Badge tone="warn">Manual entry</Badge>
                                <div className="mt-0.5 text-[12px]">
                                  {r.away_reason ?? "no reason given"}
                                  {r.check_in_distance_m != null
                                    && ` · ${metres(r.check_in_distance_m)} away`}
                                </div>
                              </>
                            : r.check_in_distance_m == null ? "—"
                            : r.within_geofence === false
                              ? <Badge tone="warn">Outside · {metres(r.check_in_distance_m)}</Badge>
                              : `${metres(r.check_in_distance_m)} from centre`}
                          {r.override_reason && (
                            <div className="mt-0.5 text-[12px]">{r.override_reason}</div>
                          )}
                        </td>
                        <td>
                          {r.status
                            ? <Badge tone={TONE[r.status]}>{titleCase(r.status)}</Badge>
                            : <Badge tone="mute">Not marked</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        <div className="lg:col-span-2">
          <OverrideForm staff={staffList} date={date} />
        </div>
      </div>
    </>
  );
}
