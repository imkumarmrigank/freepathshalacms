import Link from "next/link";
import { allowedCenterIds, requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { centersForUser } from "@/lib/queries";
import { Alert, Avatar, Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ROLE_LABEL, canManageStaff, type Role } from "@/lib/roles";
import { fmtDateTime } from "@/lib/format";
import StaffForm, { type Staff } from "./StaffForm";

export default async function StaffPage({
  searchParams,
}: { searchParams: Promise<{ edit?: string; test?: string }> }) {
  const user = await requireUser();
  if (!canManageStaff(user.role))
    return <Alert kind="bad">You don’t have access to staff management.</Alert>;

  const { edit, test } = await searchParams;
  // Test logins are not staff. Only a super admin can see them, and only by
  // asking: the list is the real team unless this is on.
  const showTest = test === "1" && user.role === "super_admin";
  const centers = await centersForUser(user);

  const scope = user.role === "super_admin" ? "" : " AND u.center_id = $1";
  const params = user.role === "super_admin" ? [] : [user.centerId];

  const rows = await query<{
    id: number; name: string; email: string; phone: string | null; role: Role;
    center_id: number | null; center_name: string | null; designation: string | null;
    subject: string | null; is_active: boolean; last_login_at: string | null;
    is_manager: boolean; is_test: boolean; also_at: string | null;
  }>(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.center_id, c.name AS center_name,
            u.designation, u.subject, u.is_active, u.last_login_at, u.is_test,
            (c.manager_id = u.id) AS is_manager,
            (SELECT group_concat(x.name ORDER BY x.code SEPARATOR ', ')
               FROM user_centers uc JOIN centers x ON x.id = uc.center_id
              WHERE uc.user_id = u.id AND u.role IN ('teacher','center_manager')) AS also_at
       FROM users u LEFT JOIN centers c ON c.id = u.center_id
      WHERE ${showTest ? "u.is_test" : "NOT u.is_test"} ${scope}
      ORDER BY u.role, u.name`,
    params,
  );

  const editing = edit
    ? await one<Staff>(
        `SELECT id, name, email, phone, role, center_id, designation, subject, is_active, is_test
           FROM users WHERE id = $1`,
        [Number(edit)])
    : null;

  const extraCentres = editing
    ? (await query<{ center_id: number }>(
        "SELECT center_id FROM user_centers WHERE user_id = $1", [editing.id]))
        .map((r) => Number(r.center_id))
    : [];

  return (
    <>
      <PageHeader title="Staff"
        subtitle={showTest
          ? "Test logins — hidden from every list, count and report"
          : user.role === "super_admin"
            ? "Managers and teachers across all centres"
            : `Teachers at ${user.centerName}`}
        right={
          <div className="flex items-center gap-2">
            {user.role === "super_admin" && (
              <Link href={showTest ? "/manage/staff" : "/manage/staff?test=1"}
                className="btn btn-ghost btn-sm">
                {showTest ? "Back to staff" : "Test logins"}
              </Link>
            )}
            {edit && <Link href="/manage/staff" className="btn btn-ghost">Cancel edit</Link>}
          </div>
        } />

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Card pad={false}>
            {rows.length === 0 ? (
              <Empty title={showTest ? "No test logins" : "No staff yet"}
                hint={showTest
                  ? "Add one with the form, ticking “Test login”."
                  : "Add your first teacher using the form."} />
            ) : (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>Name</th><th>Role</th><th>Centre</th><th>Last login</th><th></th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={r.name} size={32} />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{r.name}</div>
                              <div className="truncate text-[12px] text-[var(--muted)]">{r.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1.5">
                            <Badge tone={r.role === "super_admin" || r.role === "admin" ? "info"
                              : r.role === "mentor" ? "warn"
                              : r.role === "center_manager" ? "ok" : "mute"}>
                              {ROLE_LABEL[r.role]}
                            </Badge>
                            {r.role === "misc_teacher" && r.subject && (
                              <Badge tone="mute" dot={false}>{r.subject}</Badge>
                            )}
                            {r.is_manager && <Badge tone="info" dot={false}>Centre head</Badge>}
                            {!r.is_active && <Badge tone="bad">Disabled</Badge>}
                            {r.is_test && <Badge tone="warn">Test login</Badge>}
                          </div>
                        </td>
                        <td className="text-[var(--muted)]">
                          {r.center_name ?? "—"}
                          {r.also_at && <div className="text-[12px]">Also: {r.also_at}</div>}
                        </td>
                        <td className="text-[13px] text-[var(--muted)]">
                          {r.last_login_at ? fmtDateTime(r.last_login_at) : "Never"}
                        </td>
                        <td>
                          <Link href={`/manage/staff?edit=${r.id}${showTest ? "&test=1" : ""}`}
                            className="btn btn-ghost btn-sm">Edit</Link>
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
          <StaffForm staff={editing} centers={centers} key={editing?.id ?? "new"}
            isAdmin={user.role === "super_admin"} ownCenterId={user.centerId}
            actorRole={user.role} extraCentres={extraCentres} />
        </div>
      </div>
    </>
  );
}
