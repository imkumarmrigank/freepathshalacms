"use client";
import { useActionState } from "react";
import { addAbsenceNote, cancelAbsenceNote } from "../actions";
import { Card } from "@/components/ui";
import { FormMessage, Submit } from "@/components/form";
import { fmtDate, today } from "@/lib/format";
import { PLANNED_ABSENCE_REASONS } from "@/lib/attendance-meta";

export type AbsenceNote = {
  id: number; start_date: string; end_date: string; reason: string;
  by: string | null; created_at: string; cancelled: boolean;
};

/** Planned absences for one child, with who wrote each and why. */
export default function AbsenceCard({
  studentId, notes, canEdit,
}: { studentId: number; notes: AbsenceNote[]; canEdit: boolean }) {
  const [addState, add] = useActionState(addAbsenceNote, null);
  const [delState, del] = useActionState(cancelAbsenceNote, null);
  const live = notes.filter((n) => !n.cancelled);

  return (
    <Card>
      <h2 className="mb-1 text-[15px] font-semibold">Planned absence</h2>
      <p className="mb-3 text-[13px] text-[var(--muted)]">
        A child absent for more than 30 days is taken off the roll automatically. If you know they
        will be away, note it here — if they are not back within 7 days of the last day, they go off
        the roll with your reason on them.
      </p>
      <FormMessage state={delState} />
      {live.length === 0 ? (
        <p className="mb-3 text-[13px] text-[var(--muted)]">No planned absence.</p>
      ) : (
        <ul className="mb-3 space-y-2">
          {live.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-2 text-[13px]">
              <span>
                <span className="font-medium">{fmtDate(n.start_date)} to {fmtDate(n.end_date)}</span>
                {" — "}{n.reason}
                <span className="block text-[12px] text-[var(--faint)]">
                  {n.by ? `Noted by ${n.by}` : "Noted"} on {n.created_at}
                </span>
              </span>
              {canEdit && (
                <form action={del}>
                  <input type="hidden" name="id" value={n.id} />
                  <button className="btn btn-ghost btn-sm" type="submit">Remove</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form action={add} className="space-y-2 border-t border-[var(--border)] pt-3">
          <FormMessage state={addState} />
          <input type="hidden" name="student_id" value={studentId} />
          <div className="grid grid-cols-2 gap-2">
            <label><span className="mb-1 block text-[12px] text-[var(--muted)]">First day away</span>
              <input className="input" type="date" name="start_date" defaultValue={today()} required /></label>
            <label><span className="mb-1 block text-[12px] text-[var(--muted)]">Last day away</span>
              <input className="input" type="date" name="end_date" required /></label>
          </div>
          <label className="block">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">Why</span>
            <select className="select" name="reason" required defaultValue="">
              <option value="" disabled>Choose a reason…</option>
              {PLANNED_ABSENCE_REASONS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <Submit>Save planned absence</Submit>
        </form>
      )}
    </Card>
  );
}
