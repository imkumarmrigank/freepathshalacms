"use client";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { decideRequests } from "./actions";
import { Card, Empty } from "@/components/ui";
import { FormMessage } from "@/components/form";
import { fmtDate } from "@/lib/format";
import type { RequestRow } from "@/lib/promotion-requests";

export default function RequestList({ rows }: { rows: RequestRow[] }) {
  const [state, action, pending] = useActionState(decideRequests, null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [asking, setAsking] = useState<"approve" | "decline" | null>(null);
  const [note, setNote] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const chosen = rows.filter((r) => ticked.has(Number(r.id)));
  const toggle = (id: number) => setTicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <form ref={form} action={action}>
      {chosen.map((r) => <input key={r.id} type="hidden" name="request_id" value={r.id} />)}
      <input type="hidden" name="verdict" value={asking ?? ""} />
      <input type="hidden" name="note" value={note} />
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-[13px]">
          <strong>Waiting for your decision</strong>
          <span className="text-[var(--muted)]">· {rows.length}</span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost" disabled={chosen.length === 0 || pending}
              onClick={() => { setNote(""); setAsking("decline"); }}>Decline</button>
            <button type="button" className="btn btn-primary" disabled={chosen.length === 0 || pending}
              onClick={() => { setNote(""); setAsking("approve"); }}>
              {pending ? "Saving…" : chosen.length ? `Approve ${chosen.length}` : "Approve"}</button>
          </span>
        </div>
        {rows.length === 0 ? (
          <Empty title="Nothing waiting" hint="When a teacher asks for a child to move up a class, it shows here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl w-full text-[13px]">
              <thead>
                <tr>
                  <th className="w-10"><input type="checkbox" aria-label="Select all"
                    checked={ticked.size === rows.length}
                    onChange={(e) => setTicked(new Set(e.target.checked ? rows.map((r) => Number(r.id)) : []))} /></th>
                  <th>Student</th><th>Centre</th><th>Move</th><th>Reason</th><th>Asked by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={ticked.has(Number(r.id)) ? "bg-[#f5f8ff]" : ""}>
                    <td><input type="checkbox" aria-label={`Select ${r.student}`}
                      checked={ticked.has(Number(r.id))} onChange={() => toggle(Number(r.id))} /></td>
                    <td>
                      <Link href={`/students/${r.student_id}`} className="font-medium hover:text-[var(--brand)]">{r.student}</Link>
                      <div className="text-[12px] text-[var(--muted)]">{r.enrollment_no}</div>
                    </td>
                    <td>{r.center}</td>
                    <td className="whitespace-nowrap">{r.from_class} → <strong>{r.to_class}</strong></td>
                    <td className="max-w-[320px]">{r.reason}</td>
                    <td>{r.requested_by ?? "—"}
                      <div className="text-[12px] text-[var(--muted)]">{fmtDate(r.requested_at)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="mt-2"><FormMessage state={state} /></div>

      {asking && (
        <div role="dialog" aria-modal="true" aria-label="Confirm decision"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4"
          onClick={() => setAsking(null)}>
          <div className="flex max-h-[85vh] w-full max-w-[520px] flex-col rounded-[14px] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-[17px] font-semibold">{asking === "approve" ? "Approve and move these children?" : "Decline these requests?"}</h2>
              <p className="mt-1 text-[13.5px] text-[var(--muted)]">
                {asking === "approve"
                  ? "They move to the new class straight away and appear in that class's attendance register."
                  : "They stay in their present class. The teacher will see your reason."}
              </p>
            </div>
            <ol className="min-h-0 flex-1 list-decimal overflow-y-auto px-9 py-3 text-[13.5px]">
              {chosen.map((r) => (
                <li key={r.id} className="py-0.5">{r.student}
                  <span className="text-[12px] text-[var(--muted)]"> · {r.from_class} → {r.to_class}</span></li>
              ))}
            </ol>
            {asking === "decline" && (
              <div className="px-5 pb-3">
                <input className="input w-full" autoFocus placeholder="Why? (required)" value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
              <button type="button" className="btn btn-ghost" onClick={() => setAsking(null)}>Go back</button>
              <button type="button" className="btn btn-primary" disabled={asking === "decline" && !note.trim()}
                onClick={() => {
                  form.current?.requestSubmit();
                  setTimeout(() => { setAsking(null); setTicked(new Set()); }, 0);
                }}>
                {asking === "approve" ? `Yes, move these ${chosen.length}` : `Yes, decline these ${chosen.length}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
