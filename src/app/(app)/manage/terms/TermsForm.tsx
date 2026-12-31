"use client";
import { startTransition, useActionState, useState } from "react";
import { saveTerms } from "./actions";
import { FormMessage } from "@/components/form";
import { fmtDate } from "@/lib/format";
import {
  chain, EXAM_DAYS, firstAfter, fullTermEnd, inTerm, TERM_DAYS, type Term,
} from "@/lib/term-dates";

export default function TermsForm({
  days, initial, sessionEnd, saved,
}: { days: string[]; initial: Term[]; sessionEnd: string; saved: boolean }) {
  const [state, action, saving] = useActionState(saveTerms, null);
  const [v, setV] = useState({
    start: initial[0].start, end1: initial[0].end, end2: initial[1].end, end3: initial[2].end,
  });
  const complete = Object.values(v).every(Boolean);
  const terms = chain(days, v.start, v.end1, v.end2, v.end3);

  // moving a start or end carries the full-length dates of what follows with it;
  // those can then be adjusted in turn
  const change = (key: keyof typeof v, value: string) => setV((old) => {
    const next = { ...old, [key]: value };
    if (!value) return next;
    if (key === "start") next.end1 = fullTermEnd(days, value);
    if (key === "start" || key === "end1")
      next.end2 = fullTermEnd(days, firstAfter(days, next.end1) ?? next.end1);
    return next;
  });

  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      <FormMessage state={state} />
      {!saved && !state?.ok && (
        <p className="mb-3 text-[13px] text-[#b45309]">
          These are suggested dates. Nothing uses them until you save.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="table w-full min-w-[680px]">
          <thead>
            <tr>
              <th>Term</th><th>Starts</th><th>Ends</th><th>Working days</th>
              <th>Syllabus</th><th>Exams and marks</th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t, i) => {
              const all = complete ? inTerm(days, t) : [];
              const endKey = (["end1", "end2", "end3"] as const)[i];
              const examFrom = all.length > EXAM_DAYS ? all[all.length - EXAM_DAYS] : null;
              return (
                <tr key={t.term}>
                  <td className="whitespace-nowrap font-medium">Term {t.term}</td>
                  <td>
                    {i === 0
                      ? <input className="input" type="date" name="start" aria-label="Term 1 starts" required
                          min={days[0]} max={sessionEnd} value={v.start}
                          onChange={(e) => change("start", e.target.value)} />
                      : <span title="The working day after the term before">{complete ? fmtDate(t.start) : "—"}</span>}
                  </td>
                  <td>
                    <input className="input" type="date" name={endKey} aria-label={`Term ${t.term} ends`} required
                      min={t.start} max={sessionEnd} value={v[endKey]}
                      onChange={(e) => change(endKey, e.target.value)} />
                  </td>
                  <td className="tabular-nums">
                    {all.length}
                    {i < 2 && all.length !== TERM_DAYS && (
                      <span className="block text-[11.5px] text-[#b45309]">usual {TERM_DAYS}</span>
                    )}
                  </td>
                  <td className="tabular-nums">{Math.max(0, all.length - EXAM_DAYS)} days</td>
                  <td className="whitespace-nowrap">{examFrom ? `${fmtDate(examFrom)} – ${fmtDate(all[all.length - 1])}` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save term dates"}
        </button>
      </div>
    </form>
  );
}
