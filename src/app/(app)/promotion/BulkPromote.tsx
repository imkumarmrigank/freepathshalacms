"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { bulkSetPromotion } from "../students/actions";
import { Card } from "@/components/ui";
import { FormMessage } from "@/components/form";

export type PromoteRow = {
  enrollmentId: number; studentId: number; name: string; enrollmentNo: string;
  section: string | null; decision: string; remark: string | null; remarkBy: string | null;
  yearPct: number | null; passed: boolean | null;
};

const DECISION_LABEL: Record<string, string> = {
  promote: "Promote", retain: "Retain", hold: "Hold", auto: "Not decided yet",
};
const DECISION_STYLE: Record<string, string> = {
  promote: "bg-[#ecfdf3] text-[#067647]", retain: "bg-[#fef3f2] text-[#b42318]",
  hold: "bg-[#fffaeb] text-[#b54708]", auto: "bg-[#f2f4f7] text-[#475467]",
};

export default function BulkPromote({
  rows, nextClass, className, options, selected,
}: {
  rows: PromoteRow[]; nextClass: string | null; className: string;
  options: { value: string; label: string }[]; selected: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(bulkSetPromotion, null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [decision, setDecision] = useState("promote");
  const [remarks, setRemarks] = useState("");

  const all = rows.map((r) => r.enrollmentId);
  const passers = useMemo(() => rows.filter((r) => r.passed === true).map((r) => r.enrollmentId), [rows]);
  const undecided = useMemo(() => rows.filter((r) => !r.decision || r.decision === "auto").map((r) => r.enrollmentId), [rows]);
  const toggle = (id: number) => setTicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickSet = (ids: number[]) => setTicked(new Set(ids));
  const needsRemark = decision !== "promote";
  const verb = decision === "promote" ? "Promote" : decision === "retain" ? "Retain" : "Hold";

  return (
    <div className="pb-64 lg:pb-32">
      <Card className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block">
            <span className="label-cap">Class</span>
            <select className="input mt-1 min-w-[260px]" value={selected}
              onChange={(e) => router.push(`/promotion?c=${e.target.value}`)}>
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <p className="text-[13px] text-[var(--muted)]">
            {nextClass ? <>Next class: <strong>{nextClass}</strong>.</> : "Highest class — the children pass out."}{" "}
            This records your decision; the office runs the year-end move.
          </p>
        </div>
      </Card>

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-[13px]">
          <strong>{className}</strong>
          <span className="text-[var(--muted)]">· {rows.length} children</span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => pickSet(all)}>Select all</button>
            <button type="button" className="btn btn-ghost" disabled={passers.length === 0}
              onClick={() => pickSet(passers)}>Select who passed ({passers.length})</button>
            <button type="button" className="btn btn-ghost" disabled={undecided.length === 0}
              onClick={() => pickSet(undecided)}>Select not yet decided ({undecided.length})</button>
            <button type="button" className="btn btn-ghost" onClick={() => pickSet([])}>Clear</button>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl w-full text-[13px]">
            <thead>
              <tr>
                <th className="w-10"><input type="checkbox" aria-label="Select all"
                  checked={rows.length > 0 && ticked.size === rows.length}
                  onChange={(e) => pickSet(e.target.checked ? all : [])} /></th>
                <th>Student</th><th>Section</th><th className="text-right">Year result</th>
                <th>Your decision</th><th>Remark</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const d = r.decision || "auto";
                return (
                  <tr key={r.enrollmentId} className={ticked.has(r.enrollmentId) ? "bg-[#f5f8ff]" : ""}>
                    <td><input type="checkbox" aria-label={`Select ${r.name}`}
                      checked={ticked.has(r.enrollmentId)} onChange={() => toggle(r.enrollmentId)} /></td>
                    <td>
                      <Link href={`/students/${r.studentId}`} className="font-medium hover:text-[var(--brand)]">{r.name}</Link>
                      <div className="text-[12px] text-[var(--muted)]">{r.enrollmentNo}</div>
                    </td>
                    <td>{r.section ?? "—"}</td>
                    <td className="text-right tabular-nums">
                      {r.yearPct === null ? <span className="text-[var(--muted)]">No marks</span> : (
                        <>{r.yearPct}%{" "}
                          <span className={r.passed ? "text-[#067647]" : "text-[#b42318]"}>
                            {r.passed ? "pass" : "below pass mark"}</span></>
                      )}
                    </td>
                    <td><span className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${DECISION_STYLE[d] ?? DECISION_STYLE.auto}`}>
                      {DECISION_LABEL[d] ?? d}</span></td>
                    <td className="max-w-[320px] text-[12.5px] text-[var(--muted)]">
                      {r.remark ?? "—"}{r.remarkBy && r.remark ? <span> — {r.remarkBy}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <form action={action}
        className="fixed inset-x-0 bottom-[3.75rem] z-30 border-t border-[var(--border)] bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(16,24,40,0.08)] lg:bottom-0 lg:left-[236px] no-print">
        {[...ticked].map((id) => <input key={id} type="hidden" name="enrollment_id" value={id} />)}
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium">{ticked.size} selected</span>
          <select className="input" name="promotion_decision" value={decision}
            onChange={(e) => setDecision(e.target.value)}>
            <option value="promote">Promote{nextClass ? ` to ${nextClass}` : ""}</option>
            <option value="retain">Retain in the same class</option>
            <option value="hold">Hold — decide later</option>
          </select>
          <input className="input min-w-[220px] flex-1" name="promotion_remarks" value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={needsRemark ? "Why? (required)" : "Remark for the office (optional)"} />
          <button type="submit" className="btn btn-primary" disabled={pending || ticked.size === 0}>
            {pending ? "Saving…" : `${verb} ${ticked.size} ${ticked.size === 1 ? "student" : "students"}`}
          </button>
        </div>
        <div className="mx-auto mt-1 max-w-[1120px]"><FormMessage state={state} /></div>
      </form>
    </div>
  );
}
