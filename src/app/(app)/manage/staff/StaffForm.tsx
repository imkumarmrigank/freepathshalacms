"use client";
import { useActionState, useState } from "react";
import { saveStaff } from "../actions";
import { Card, Field } from "@/components/ui";
import { FormMessage, Submit } from "@/components/form";
import { CREATABLE_ROLES, ROLE_LABEL, canWorkAtSeveralCentres, needsCentre, type Role } from "@/lib/roles";

export type Staff = {
  id: number; name: string; email: string; phone: string | null; role: string;
  center_id: number | null; designation: string | null; subject: string | null;
  is_active: boolean; is_test?: boolean;
};

export default function StaffForm({
  staff, centers, isAdmin, ownCenterId, actorRole, extraCentres = [],
}: {
  extraCentres?: number[];
  staff?: Staff | null;
  centers: { id: number; code: string; name: string }[];
  isAdmin: boolean;
  ownCenterId: number | null;
  actorRole: Role;
}) {
  const [state, action] = useActionState(saveStaff, null);
  const allowed = CREATABLE_ROLES[actorRole];
  const [role, setRole] = useState<string>(staff?.role ?? allowed[allowed.length - 1] ?? "teacher");
  const centreless = !needsCentre(role as Role);

  return (
    <Card>
      <h2 className="mb-4 text-[15px] font-semibold">{staff ? "Edit staff member" : "Add staff member"}</h2>
      <form action={action}>
        {staff && <input type="hidden" name="id" value={staff.id} />}
        <FormMessage state={state} />
        <Field label="Full name *"><input className="input" name="name" defaultValue={staff?.name ?? ""} required /></Field>
        <Field label="Email *" hint="This is their login id">
          <input className="input" type="email" name="email" defaultValue={staff?.email ?? ""} required />
        </Field>
        <Field label="Phone"><input className="input" name="phone" defaultValue={staff?.phone ?? ""} /></Field>

        {allowed.length > 1 ? (
          <>
            <Field label="Role *">
              <select className="select" name="role" value={role}
                onChange={(e) => setRole(e.target.value)}>
                {allowed.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
            </Field>

            {centreless ? (
              <p className="mb-4 rounded-[9px] bg-[var(--brand-soft)] px-3.5 py-2.5 text-[13px] text-[var(--brand)]">
                {role === "backup_teacher"
                  ? "A backup teacher is not attached to a centre — they work at whichever centre they are assigned to cover, under Backup Cover."
                  : role === "mentor"
                    ? "A mentor works across every centre, on parent meetings, follow-ups and progress reports."
                    : role === "misc_teacher"
                      ? "A misc teacher (music, drawing, dance, etc.) visits any centre — no fixed centre needed."
                      : "This role works across every centre."}
              </p>
            ) : (
              <Field label="Centre *">
                <select className="select" name="center_id" required
                  defaultValue={staff?.center_id ?? ""}>
                  <option value="">Select centre</option>
                  {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                </select>
              </Field>
            )}
          </>
        ) : (
          <>
            <input type="hidden" name="role" value={allowed[0] ?? "teacher"} />
            <input type="hidden" name="center_id" value={ownCenterId ?? ""} />
            <p className="mb-4 rounded-[9px] bg-[var(--brand-soft)] px-3.5 py-2.5 text-[13px] text-[var(--brand)]">
              Teachers you add join your centre.
            </p>
          </>
        )}

        {canWorkAtSeveralCentres(role as Role) && (actorRole === "super_admin" || actorRole === "admin") && (
          <fieldset className="mb-4">
            <legend className="text-[13px] font-medium">Also works at</legend>
            <p className="mb-2 text-[12px] text-[var(--muted)]">
              Tick any other centre this person may work at, with the same rights as at their own.
              The centre above stays their own.
            </p>
            <input type="hidden" name="extra_present" value="1" />
            <div className="grid grid-cols-2 gap-1.5">
              {centers.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" name="extra_center_id" value={c.id} className="h-4 w-4"
                    defaultChecked={extraCentres.includes(Number(c.id))} />
                  {c.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {role === "misc_teacher" && (
          <Field label="Subject / specialisation *"
            hint="e.g. Music, Drawing, Dance, Art…">
            <input className="input" name="subject" required
              defaultValue={staff?.subject ?? ""}
              placeholder="Music" />
          </Field>
        )}
        <Field label="Designation"><input className="input" name="designation" defaultValue={staff?.designation ?? ""} /></Field>
        <Field label={staff ? "New password" : "Initial password *"}
          hint={staff ? "Leave blank to keep the current password" : "At least 8 characters"}>
          <input className="input" type="password" name="password" autoComplete="new-password"
            required={!staff} minLength={8} />
        </Field>
        {staff && (
          <label className="mb-4 flex items-center gap-2.5">
            <input type="checkbox" name="is_active" className="h-4 w-4" defaultChecked={staff.is_active} />
            <span className="text-[13px]">Account is active</span>
          </label>
        )}
        {isAdmin && (
          <label className="mb-4 flex items-start gap-2.5">
            <input type="checkbox" name="is_test" className="mt-0.5 h-4 w-4"
              defaultChecked={staff?.is_test ?? false} />
            <span className="text-[13px]">
              Test login
              <span className="block text-[12px] text-[var(--muted)]">
                A real login for trying the system as this role. It is left out of every
                staff list, count, day book, dashboard and report — and so is the work it
                does. Find these again under “Test logins”.
              </span>
            </span>
          </label>
        )}
        <Submit>{staff ? "Save changes" : "Add staff member"}</Submit>
      </form>
    </Card>
  );
}
