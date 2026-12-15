"use client";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { bulkSetPromotion } from "../students/actions";
import { Card } from "@/components/ui";
import { FormMessage } from "@/components/form";

export type PromoteRow = {
  enrollmentId: number; studentId: number; name: string; enrollmentNo: string;
  section: string | null; decision: string; targetName: string | null; movedTo: string | null;
  remark: string | null; remarkBy: string | null;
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
  rows, targets, className, options, selected,
}: {
  rows: PromoteRow[]; targets: { id: number; name: string; allotted: boolean }[]; className: string;
  options: { value: string; label: string }[]; selected: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(bulkSetPromotion, null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [decision, setDecision] = useState("promote");
  const [remarks, setRemarks] = useState("");
  const nextClass = targets[0]?.name ?? null;
  const [targetId, setTargetId] = useState<number | null>(targets[0]?.id ?? null);
  const targetName = targets.find((t) => t.id === targetId)?.name ?? nextClass;
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const all = rows.filter((r) => !r.movedTo).map((r) => r.enrollmentId);
  const passers = useMemo(() => rows.filter((r) => !r.movedTo && r.passed === true).map((r) => r.enrollmentId), [rows]);
  const undecided = useMemo(() => rows.filter((r) => !r.movedTo && (!r.decision || r.decision === "auto")).map((r) => r.enrollmentId), [rows]);
  const toggle = (id: number) => setTicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickSet = (ids: number[]) => setTicked(new Set(ids));
  const needsRemark = decision !== "promote";
  const chosen = rows.filter((r) => ticked.has(r.enrollmentId));
  const outcome = decision === "promote" ? (targetName ? `promoted to ${targetName}` : "passed out")
    : decision === "retain" ? "kept in the same class" : "put on hold";
  function review() {
    if (ticked.size === 0) return setProblem("Tick at least one student first.");
    if (needsRemark && !remarks.trim()) return setProblem("Say why — a remark is needed to retain or hold.");
    setProblem(null);
    setConfirming(true);
  }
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
            {nextClass ? <>Next class in the ladder: <strong>{nextClass}</strong>; you can choose another below.</> : "Highest class — the children pass out."}{" "}
            Promoting places the child in the next class of the next session right away; retain and hold are recorded for the office.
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
                  checked={all.length > 0 && ticked.size === all.length}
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
                      checked={ticked.has(r.enrollmentId)} disabled={!!r.movedTo} onChange={() => toggle(r.enrollmentId)} /></td>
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
                    <td>{r.movedTo ? (
                      <span className="rounded-full bg-[#ecfdf3] px-2 py-0.5 text-[12px] font-medium text-[#067647]">
                        Moved to {r.movedTo}</span>
                    ) : (
                      <span className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${DECISION_STYLE[d] ?? DECISION_STYLE.auto}`}>
                        {DECISION_LABEL[d] ?? d}{d === "promote" && r.targetName ? ` → ${r.targetName}` : ""}</span>
                    )}</td>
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

      <form ref={formRef} action={action}
        className="fixed inset-x-0 bottom-[3.75rem] z-30 border-t border-[var(--border)] bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(16,24,40,0.08)] lg:bottom-0 lg:left-[236px] no-print">
        {[...ticked].map((id) => <input key={id} type="hidden" name="enrollment_id" value={id} />)}
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium">{ticked.size} selected</span>
          <select className="input" name="promotion_decision" value={decision}
            onChange={(e) => setDecision(e.target.value)}>
            <option value="promote">Promote (move up)</option>
            <option value="retain">Retain in the same class</option>
            <option value="hold">Hold — decide later</option>
          </select>
          {decision === "promote" && targets.length > 0 && (
            <label className="flex items-center gap-2 text-[13px]">
              <span className="text-[var(--muted)]">to class</span>
              <select className="input" name="target_class_id" value={targetId ?? ""}
                onChange={(e) => setTargetId(Number(e.target.value))}>
                {targets.map((t, i) => (
                  <option key={t.id} value={t.id} disabled={!t.allotted}>
                    {t.name}{i === 0 ? " (next)" : ""}{t.allotted ? "" : " — no teacher allotted yet"}</option>
                ))}
              </select>
            </label>
          )}
          <input className="input min-w-[220px] flex-1" name="promotion_remarks" value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={needsRemark ? "Why? (required)" : "Remark for the office (optional)"} />
          <button type="button" className="btn btn-primary" disabled={pending} onClick={review}>
            {pending ? "Saving…" : `${verb} ${ticked.size} ${ticked.size === 1 ? "student" : "students"}`}
          </button>
        </div>
        <div className="mx-auto mt-1 max-w-[1120px]">
          {problem && <p className="text-[13px] text-[#b42318]">{problem}</p>}
          <FormMessage state={state} />
        </div>
      </form>

      {confirming && (
        <div role="dialog" aria-modal="true" aria-label="Confirm promotion"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4 no-print"
          onClick={() => setConfirming(false)}>
          <div className="flex max-h-[85vh] w-full max-w-[520px] flex-col rounded-[14px] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-[17px] font-semibold">Please confirm</h2>
              <p className="mt-1 text-[13.5px] text-[var(--muted)]">
                You are about to mark <strong className="text-[var(--text)]">{chosen.length} {chosen.length === 1 ? "student" : "students"}</strong>{" "}
                of {className} as <strong className="text-[var(--text)]">{outcome}</strong>.
                {decision === "promote" && targetName && " They will be placed in that class for the next session straight away."}
              </p>
            </div>
            <ol className="min-h-0 flex-1 list-decimal overflow-y-auto px-9 py-3 text-[13.5px]">
              {chosen.map((r) => (
                <li key={r.enrollmentId} className="py-0.5">
                  {r.name} <span className="text-[12px] text-[var(--muted)]">· {r.enrollmentNo}</span>
                  {r.passed === false && decision === "promote" && (
                    <span className="ml-1 text-[12px] text-[#b42318]">(below pass mark)</span>
                  )}
                </li>
              ))}
            </ol>
            {remarks.trim() && (
              <p className="border-t border-[var(--border)] px-5 py-2 text-[13px] text-[var(--muted)]">
                Remark: {remarks.trim()}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                Go back
              </button>
              <button type="button" className="btn btn-primary" autoFocus
                onClick={() => { setConfirming(false); formRef.current?.requestSubmit(); }}>
                Yes, {decision === "promote" ? "promote" : decision === "retain" ? "retain" : "hold"} these {chosen.length}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
