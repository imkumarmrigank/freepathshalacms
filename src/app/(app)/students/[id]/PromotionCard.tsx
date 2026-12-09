"use client";
import { useActionState, useState } from "react";
import { setPromotionDecision } from "../actions";
import { Card } from "@/components/ui";
import { FormMessage, Submit } from "@/components/form";
import { fmtDate } from "@/lib/format";

const LABEL: Record<string, string> = {
  promote: "Promote to next class", retain: "Retain in same class", hold: "Hold — decide later",
};

/**
 * The teacher's say on whether this child moves up, with the reason. Everyone
 * who can open the child's page sees it, so the office reads it as written.
 */
export type PromotionBrief = {
  attendancePct: number | null; daysMarked: number;
  promotional: { title: string; pct: number | null; obtained: number; max: number }[];
  yearPct: number | null; wouldPass: boolean | null;
  flagOpen: { urgency: string; reasons: string[]; note: string | null } | null;
  flagsThisYear: number;
};

export default function PromotionCard({
  enrollmentId, decision, remarks, markedBy, markedAt, canEdit, nextClassName, brief,
}: {
  brief: PromotionBrief | null;
  enrollmentId: number; decision: string; remarks: string | null;
  markedBy: string | null; markedAt: string | null; canEdit: boolean;
  nextClassName: string | null;
}) {
  const [state, action] = useActionState(setPromotionDecision, null);
  const [pick, setPick] = useState(decision);

  return (
    <Card>
      <h2 className="mb-1 text-[15px] font-semibold">Promotion to the next class</h2>
      <p className="mb-3 text-[13px] text-[var(--muted)]">
        {nextClassName ? `Next class: ${nextClassName}. ` : "Highest class — the child passes out. "}
        {remarks || markedBy ? "" : "Nobody has given an opinion yet."}
      </p>
      {brief && (
        <dl className="mb-3 space-y-1 rounded-[10px] bg-[#fafaff] p-3 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--muted)]">Marks this year</dt>
            <dd className="font-medium">
              {brief.yearPct === null ? "No marks entered"
                : <>{brief.yearPct}%{brief.wouldPass !== null && (
                    <span className={brief.wouldPass ? " text-[var(--ok)]" : " text-[var(--bad)]"}>
                      {" "}· {brief.wouldPass ? "above" : "below"} the pass mark</span>)}</>}
            </dd>
          </div>
          {brief.promotional.map((t) => (
            <div key={t.title} className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">{t.title}</dt>
              <dd className="font-medium">{t.pct === null ? "—" : `${t.pct}%`} <span className="font-normal text-[var(--faint)]">({t.obtained}/{t.max})</span></dd>
            </div>
          ))}
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--muted)]">Attendance</dt>
            <dd className="font-medium">{brief.attendancePct === null ? "—" : `${brief.attendancePct}%`}
              <span className="font-normal text-[var(--faint)]"> ({brief.daysMarked} days)</span></dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--muted)]">Misconduct / referral</dt>
            <dd className={`text-right font-medium ${brief.flagOpen ? "text-[var(--bad)]" : ""}`}>
              {brief.flagOpen
                ? `Flagged — ${brief.flagOpen.reasons.join(", ") || "referred to the mentor"}`
                : brief.flagsThisYear > 0 ? `None open (${brief.flagsThisYear} earlier this year)` : "None"}
            </dd>
          </div>
        </dl>
      )}
      {canEdit ? (
        <form action={action} className="space-y-2">
          <FormMessage state={state} />
          <input type="hidden" name="enrollment_id" value={enrollmentId} />
          <select className="select" name="promotion_decision" value={pick}
            onChange={(e) => setPick(e.target.value)}>
            {Object.entries(LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <textarea className="textarea" name="promotion_remarks" rows={3}
            defaultValue={remarks ?? ""}
            required={pick !== "promote"}
            placeholder={pick === "promote"
              ? "Teacher's remarks (optional) — e.g. reads fluently, ready for the next class"
              : "Why — the office reads this"} />
          <Submit>Save remark</Submit>
        </form>
      ) : (
        <p className="text-[13px] font-medium">{LABEL[decision] ?? decision}</p>
      )}
      {!canEdit && remarks && <p className="mt-1 whitespace-pre-line text-[13px]">{remarks}</p>}
      {markedBy && (
        <p className="mt-2 text-[12px] text-[var(--faint)]">
          Last set by {markedBy}{markedAt ? ` on ${fmtDate(markedAt)}` : ""}
        </p>
      )}
    </Card>
  );
}
