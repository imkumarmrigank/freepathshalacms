"use client";
import { useActionState, useState } from "react";
import { savePairMarks } from "../actions";
import { Avatar, Badge } from "@/components/ui";
import { FormMessage, Submit } from "@/components/form";
import { grade, percentage } from "@/lib/exam-meta";
import RecoveredMark from "@/components/Recovered";

export type PairRow = {
  student_id: number; enrollment_no: string; first_name: string; last_name: string | null;
  roll_no: number | null;
  written: string | null; oral: string | null; is_absent: boolean;
};

const shown = (v: string | null) => (v === null ? "" : String(Number(v)));

/**
 * One subject's written and oral marks side by side. They are kept as two
 * papers, each with its own maximum, and saved together.
 */
export default function PairSheet({
  rows, subject, writtenId, oralId, writtenMax, oralMax, readOnly,
}: {
  rows: PairRow[]; subject: string; writtenId: number; oralId: number;
  writtenMax: number; oralMax: number; readOnly: boolean;
}) {
  const [state, action] = useActionState(savePairMarks, null);
  const [w, setW] = useState<Record<number, string>>(
    () => Object.fromEntries(rows.map((r) => [r.student_id, shown(r.written)])));
  const [o, setO] = useState<Record<number, string>>(
    () => Object.fromEntries(rows.map((r) => [r.student_id, shown(r.oral)])));
  const [absent, setAbsent] = useState<Record<number, boolean>>(
    () => Object.fromEntries(rows.map((r) => [r.student_id, r.is_absent])));

  const max = writtenMax + oralMax;
  const num = (v: string) => (v === "" ? null : Number(v));
  const totals = rows.map((r) => {
    if (absent[r.student_id]) return null;
    const a = num(w[r.student_id]), b = num(o[r.student_id]);
    return a === null && b === null ? null : (a ?? 0) + (b ?? 0);
  });
  const scored = totals.filter((n): n is number => n !== null && Number.isFinite(n));
  const entered = rows.filter((r) =>
    absent[r.student_id] || w[r.student_id] !== "" || o[r.student_id] !== "").length;
  const avg = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;
  const over = rows.filter((r) =>
    Number(w[r.student_id]) > writtenMax || Number(o[r.student_id]) > oralMax).length;

  const box = (name: string, value: string, top: number, disabled: boolean,
    set: (v: string) => void) => {
    const tooHigh = value !== "" && Number(value) > top;
    return (
      <input name={name} className="input w-[4.5rem] px-2 text-right tabular-nums"
        inputMode="decimal" type="number" min={0} max={top} step="0.5"
        disabled={disabled} value={disabled ? "" : value} placeholder={disabled ? "—" : ""}
        style={tooHigh ? { borderColor: "var(--bad)" } : undefined}
        onChange={(e) => set(e.target.value)} />
    );
  };

  return (
    <form action={action}>
      <input type="hidden" name="written_id" value={writtenId} />
      <input type="hidden" name="oral_id" value={oralId} />
      <FormMessage state={state} />

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-medium">{subject}: Written {writtenMax} + Oral {oralMax} = {max}</span>
            <span className="text-[var(--muted)]">
              Entered <strong className="tabular-nums text-[var(--text)]">{entered}/{rows.length}</strong>
            </span>
            <span className="text-[var(--muted)]">
              Average{" "}
              <strong className="tabular-nums text-[var(--text)]">
                {avg === null ? "—" : `${Math.round(avg * 10) / 10}/${max}`}
              </strong>
            </span>
          </div>
          {over > 0 && (
            <span className="text-[var(--bad)]">
              {over} entr{over === 1 ? "y is" : "ies are"} above the maximum
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="tbl tbl-tight">
            <thead>
              <tr>
                <th className="hidden w-12 sm:table-cell">Roll</th>
                <th>Student</th>
                <th className="text-right">Written<br />/ {writtenMax}</th>
                <th className="text-right">Oral<br />/ {oralMax}</th>
                <th className="text-right">Total<br />/ {max}</th>
                <th className="hidden text-right sm:table-cell">Grade</th>
                <th className="text-right">Absent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const id = r.student_id;
                const isAbsent = absent[id];
                const total = totals[i];
                const pct = total === null ? null : percentage(total, max);
                return (
                  <tr key={id}>
                    <td className="hidden tabular-nums text-[var(--muted)] sm:table-cell">{r.roll_no ?? i + 1}</td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="hidden sm:inline-flex"><Avatar name={`${r.first_name} ${r.last_name ?? ""}`} size={30} /></span>
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {r.first_name} {r.last_name ?? ""}
                            <RecoveredMark no={r.enrollment_no} />
                          </div>
                          <div className="font-mono text-[11px] text-[var(--faint)]">{r.enrollment_no}</div>
                        </div>
                      </div>
                    </td>
                    <td className="text-right">
                      {/* disabled boxes are not sent, so an absent child still needs the key */}
                      {isAbsent && <input type="hidden" name={`w_${id}`} value="" />}
                      {box(isAbsent ? "" : `w_${id}`, w[id], writtenMax, readOnly || isAbsent,
                        (v) => setW((m) => ({ ...m, [id]: v })))}
                    </td>
                    <td className="text-right">
                      {isAbsent && <input type="hidden" name={`o_${id}`} value="" />}
                      {box(isAbsent ? "" : `o_${id}`, o[id], oralMax, readOnly || isAbsent,
                        (v) => setO((m) => ({ ...m, [id]: v })))}
                    </td>
                    <td className="text-right font-medium tabular-nums">
                      {total === null ? "—" : total}
                    </td>
                    <td className="hidden text-right sm:table-cell">
                      {isAbsent
                        ? <Badge tone="mute">Absent</Badge>
                        : pct === null
                          ? <span className="text-[var(--faint)]">—</span>
                          : <Badge tone={pct >= 60 ? "ok" : "warn"} dot={false}>{grade(pct)}</Badge>}
                    </td>
                    <td className="text-right">
                      <input type="checkbox" name={`a_${id}`} className="h-4 w-4"
                        disabled={readOnly} checked={isAbsent}
                        onChange={(e) => setAbsent((a) => ({ ...a, [id]: e.target.checked }))} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {!readOnly && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Submit>Save written and oral marks</Submit>
          <span className="text-[13px] text-[var(--muted)]">
            Leave a box empty for anyone whose marks you do not have yet — you can come back to it.
          </span>
        </div>
      )}
    </form>
  );
}
