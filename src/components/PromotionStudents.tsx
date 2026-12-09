"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge, Card, Empty } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { BASIS_LABEL, OUTCOME_LABEL, OUTCOME_TONE, RECORDED_LABEL, type Outcome } from "@/lib/promotion-labels";
import type { SummaryRow } from "@/lib/promotion-summary";

type Test = {
  name: string; date: string; obtained: number; max: number; needed: number;
  papers: { subject: string; obtained: number | null; max: number; needed: number }[];
};

/**
 * The children behind the totals: a centre opens to its students, and a student
 * opens to why. Marks are fetched only for the child who is opened.
 */
export default function PromotionStudents({ rows, sessionId, recorded }:
  { rows: SummaryRow[]; sessionId: number; recorded: boolean }) {
  const words = recorded ? RECORDED_LABEL : OUTCOME_LABEL;
  const centres = new Map<number, { name: string; rows: SummaryRow[] }>();
  for (const r of rows) {
    const c = centres.get(r.centerId) ?? { name: r.center, rows: [] };
    centres.set(r.centerId, c);
    c.rows.push(r);
  }
  const [open, setOpen] = useState<number[]>([]);
  const all = open.length >= centres.size;
  const toggle = (id: number) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  if (rows.length === 0)
    return <Card><Empty title="No students to show" hint="Try wider filters." /></Card>;

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => setOpen(all ? [] : [...centres.keys()])}>
          {all ? "Close all centres" : "Open all centres"}
        </button>
      </div>
      <div className="space-y-2">
        {[...centres].map(([id, c]) => {
          const shown = open.includes(id);
          const count = (o: Outcome) => c.rows.filter((r) => r.outcome === o).length;
          return (
            <div key={id} className="card overflow-hidden">
              <button type="button" aria-expanded={shown} onClick={() => toggle(id)}
                className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-[#fafaff]">
                <span aria-hidden className="w-4 text-[var(--muted)]">{shown ? "▾" : "▸"}</span>
                <span className="text-[14px] font-semibold">{c.name}</span>
                <span className="text-[12.5px] text-[var(--muted)]">{c.rows.length} student{c.rows.length === 1 ? "" : "s"}</span>
                <span className="ml-auto flex flex-wrap gap-1.5">
                  {(["promote", "retain", "graduate", "hold"] as const).filter((o) => count(o) > 0).map((o) => (
                    <Badge key={o} tone={OUTCOME_TONE[o]} dot={false}>{words[o]} {count(o)}</Badge>
                  ))}
                </span>
              </button>
              {shown && (
                <ul className="border-t border-[var(--border)]">
                  {c.rows.map((r, i) => (
                    <Student key={`${r.studentId}-${i}`} r={r} sessionId={sessionId} recorded={recorded} />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Student({ r, sessionId, recorded }: { r: SummaryRow; sessionId: number; recorded: boolean }) {
  const words = recorded ? RECORDED_LABEL : OUTCOME_LABEL;
  const [open, setOpen] = useState(false);
  const [tests, setTests] = useState<Test[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    setFailed(false);
    try {
      const res = await fetch(`/api/promotions/student?student=${r.studentId}&session=${sessionId}`,
        { cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error();
      setTests((await res.json()).tests);
    } catch {
      setFailed(true);
    }
  };
  const toggle = () => {
    if (!open && tests === null) void load();
    setOpen(!open);
  };

  return (
    <li className="border-b border-[#f1f1f6] last:border-b-0">
      <button type="button" aria-expanded={open} onClick={toggle}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-[#fafaff]">
        <span aria-hidden className="w-4 text-[var(--faint)]">{open ? "▾" : "▸"}</span>
        <span className="min-w-[140px] text-[13.5px] font-medium">{r.student}</span>
        <span className="font-mono text-[11px] text-[var(--faint)]">{r.enrollmentNo}</span>
        <span className="text-[12.5px] text-[var(--muted)]">
          {r.fromClass}{r.section ? ` · ${r.section}` : ""} → {r.toClass ?? "—"}
        </span>
        <span className="ml-auto"><Badge tone={OUTCOME_TONE[r.outcome]} dot={false}>{words[r.outcome]}</Badge></span>
      </button>
      {open && (
        <div className="bg-[#fafaff] px-4 py-3 pl-11 text-[13px]">
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <Fact label="Decided by" value={BASIS_LABEL[r.basis]} />
            {r.remark && <Fact label={`Teacher's remark${r.remarkBy ? ` (${r.remarkBy})` : ""}`} value={r.remark} />}
            {recorded
              ? <><Fact label="Date moved" value={r.movedOn ? fmtDate(r.movedOn) : "—"} />
                  <Fact label="Moved by" value={r.movedBy ?? "—"} />
                  {r.reason && <Fact label="Reason" value={r.reason} />}</>
              : <Fact label="Total marks / needed to pass"
                  value={r.obtained === null ? "No marks entered" : `${r.obtained} / ${r.passMark}`} />}
          </dl>

          {failed ? (
            <p className="mt-3 text-[var(--bad)]">
              The marks could not be loaded. <button type="button" className="underline" onClick={load}>Try again</button>
            </p>
          ) : tests === null ? (
            <p className="mt-3 text-[var(--muted)]">Loading marks…</p>
          ) : tests.length === 0 ? (
            <p className="mt-3 text-[var(--muted)]">No exam marks are entered for this session.</p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {tests.map((t) => (
                <div key={`${t.name}-${t.date}`} className="overflow-hidden rounded-[9px] border border-[var(--border)] bg-white">
                  <div className="flex justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5 font-semibold">
                    <span>{t.name} <span className="font-normal text-[var(--faint)]">{fmtDate(t.date)}</span></span>
                    <span className="tabular-nums">{t.obtained} / {t.max}</span>
                  </div>
                  <table className="w-full text-[12.5px]">
                    <tbody>
                      {t.papers.map((p, i) => (
                        <tr key={i}>
                          <td className="px-3 py-0.5 text-[var(--muted)]">{p.subject}</td>
                          <td className={`px-3 py-0.5 text-right tabular-nums ${
                            p.obtained === null || p.obtained < p.needed ? "text-[var(--bad)]" : ""}`}>
                            {p.obtained === null ? "Absent" : p.obtained} / {p.max}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/students/${r.studentId}`} className="btn btn-ghost btn-sm">Student profile</Link>
            <Link href={`/students/${r.studentId}/report-card?session=${sessionId}`} className="btn btn-ghost btn-sm">Full marksheet</Link>
          </div>
        </div>
      )}
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="text-[var(--muted)]">{label}:</dt><dd className="font-medium">{value}</dd>
    </div>
  );
}
