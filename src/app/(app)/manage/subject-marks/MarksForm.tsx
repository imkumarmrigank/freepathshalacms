"use client";
import { startTransition, useActionState, useState } from "react";
import { saveSubjectMarks } from "./actions";
import { FormMessage } from "@/components/form";
import type { SubjectSetting } from "@/lib/subject-settings";

export default function MarksForm({
  classId, kind, settings,
}: { classId: number; kind: string; settings: SubjectSetting[] }) {
  const [state, action, saving] = useActionState(saveSubjectMarks, null);
  const text = (n: number | null) => (n === null ? "" : String(n));
  const [rows, setRows] = useState(() => settings.map((s) => ({
    subject: s.subject, optional: s.optional ? "1" : "0", mode: s.mode as string,
    written: text(s.writtenMax), oral: text(s.oralMax), pass: text(s.pass),
  })));
  const set = (i: number, key: string, value: string) =>
    setRows((r) => r.map((x, j) => (j === i ? { ...x, [key]: value } : x)));
  const total = (x: (typeof rows)[number]) =>
    (x.mode === "oral" ? 0 : Number(x.written) || 0) + (x.mode === "written" ? 0 : Number(x.oral) || 0);
  const counted = rows.filter((x) => x.optional !== "1").reduce((n, x) => n + total(x), 0);

  return (
    /* sent by hand: a form `action` resets the dropdowns to their old values after saving */
    <form onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      <FormMessage state={state} />
      <input type="hidden" name="class_level_id" value={classId} />
      <input type="hidden" name="test_kind" value={kind} />
      <div className="overflow-x-auto">
        <table className="table w-full min-w-[720px]">
          <thead>
            <tr>
              <th>Subject</th><th>Counts in total</th><th>Examined</th>
              <th>Written max</th><th>Oral max</th><th>Total</th><th>Pass marks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={x.subject}>
                <td className="font-medium">{x.subject}</td>
                <td>
                  <select className="select" name={`optional_${x.subject}`} aria-label={`${x.subject}: mandatory or optional`}
                    value={x.optional} onChange={(e) => set(i, "optional", e.target.value)}>
                    <option value="0">Mandatory</option>
                    <option value="1">Optional</option>
                  </select>
                </td>
                <td>
                  <select className="select" name={`mode_${x.subject}`} aria-label={`${x.subject}: written or oral`}
                    value={x.mode} onChange={(e) => set(i, "mode", e.target.value)}>
                    <option value="both">Written + Oral</option>
                    <option value="written">Written only</option>
                    <option value="oral">Oral only</option>
                  </select>
                </td>
                {(["written", "oral"] as const).map((k) => {
                  const off = k === "written" ? x.mode === "oral" : x.mode === "written";
                  return (
                    <td key={k}>
                      <input className="input w-24" name={`${k}_${x.subject}`} type="number" min={1} max={1000} step="0.5"
                        aria-label={`${x.subject}: ${k} maximum`} disabled={off} required={!off}
                        value={off ? "" : x[k]} onChange={(e) => set(i, k, e.target.value)} />
                    </td>
                  );
                })}
                <td className="tabular-nums">{total(x)}</td>
                <td>
                  <input className="input w-24" name={`pass_${x.subject}`} type="number" min={0} max={total(x) || undefined} step="0.5"
                    aria-label={`${x.subject}: pass marks`} placeholder="⅓"
                    value={x.pass} onChange={(e) => set(i, "pass", e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[var(--muted)]">
          Test total from mandatory subjects: <b className="tabular-nums">{counted}</b>.
          A blank pass mark means one third.
        </p>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save settings"}</button>
      </div>
    </form>
  );
}
