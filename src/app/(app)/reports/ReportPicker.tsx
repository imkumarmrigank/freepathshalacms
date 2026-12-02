"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { monthRange, periodRange } from "@/lib/periods";
import { useTransition, useState } from "react";
import { REPORTS, REPORT_GROUPS, GROUP_BY, type ReportMeta } from "@/lib/report-meta";
import { Card } from "@/components/ui";

const PRESETS = [
  { key: "today", label: "Today" },
  { key: "this-week", label: "This week" },
  { key: "last-week", label: "Last week" },
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
];

function Choice({ label, value, options, onPick }:
  { label: string; value: string; options: string[][]; onPick: (v: string) => void }) {
  return (
    <label>
      <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">{label}</span>
      <select className="select w-auto" value={value} onChange={(e) => onPick(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/** The YYYY-MM the two dates cover exactly, or "" if they are not one whole month. */
function wholeMonth(from?: string, to?: string) {
  if (!from || !to) return "";
  const r = monthRange(from.slice(0, 7));
  return r.from === from && r.to === to ? from.slice(0, 7) : "";
}

/** Months from January 2025 to now, newest first, as YYYY-MM with a readable label. */
function monthOptions() {
  const out: { value: string; label: string }[] = [];
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth();
  while (y >= 2025) {
    out.push({
      value: `${y}-${String(m + 1).padStart(2, "0")}`,
      label: new Date(y, m, 1).toLocaleString("en-IN", { month: "long", year: "numeric" }),
    });
    if (--m < 0) { m = 11; y--; }
  }
  return out;
}

export default function ReportPicker({
  available, centers, classes, sessions, current, showCenter,
}: {
  available: ReportMeta[];
  centers: { id: number; code: string; name: string }[];
  classes: { id: number; name: string }[];
  sessions: { id: number; name: string; is_current: boolean }[];
  current: Record<string, string | undefined>;
  showCenter: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(!current.report);

  const activeKey = current.report ?? available[0]?.key;
  const active = available.find((r) => r.key === activeKey) ?? available[0];

  const push = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v); else next.delete(k);
    }
    // a different report or filter is a different result; start it at page one
    next.delete("page");
    start(() => router.replace(`/reports?${next.toString()}`));
  };

  const uses = (f: string) => active?.filters.includes(f as never);

  return (
    <div className={pending ? "opacity-60" : ""}>
      {pickerOpen ? (
        <Card className="mb-4">
          <div className="mb-3 text-[13px] font-medium text-[var(--muted)]">Choose a report</div>
          <div className="space-y-3">
            {REPORT_GROUPS.filter((g) => available.some((r) => r.group === g)).map((group) => (
              <div key={group}>
                <div className="label-cap mb-1.5">{group}</div>
                <div className="flex flex-wrap gap-2">
                  {available.filter((r) => r.group === group).map((r) => (
                    <button key={r.key} type="button"
                      onClick={() => { push({ report: r.key }); setPickerOpen(false); }}
                      className={`btn btn-sm ${r.key === active?.key ? "btn-primary" : "btn-ghost"}`}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {active && (
            <p className="mt-4 border-t border-[var(--border)] pt-3 text-[13px] text-[var(--muted)]">
              {active.description}
            </p>
          )}
        </Card>
      ) : (
        <div className="mb-4 flex items-center gap-3">
          <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => setPickerOpen(true)}>
            ← All reports
          </button>
          {active && (
            <span className="text-[13px] text-[var(--muted)]">{active.label}</span>
          )}
        </div>
      )}

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          {uses("dates") && (!uses("promotion") || current.promoView === "recorded") && (
            <>
              <label>
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">From</span>
                <input className="input w-auto" type="date" value={current.from ?? ""}
                  onChange={(e) => push({ from: e.target.value })} />
              </label>
              <label>
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">To</span>
                <input className="input w-auto" type="date" value={current.to ?? ""}
                  onChange={(e) => push({ to: e.target.value })} />
              </label>
              <div className="flex gap-1.5 pb-[1px]">
                {PRESETS.map((p) => (
                  <button key={p.key} type="button" className="btn btn-ghost btn-sm h-[38px]"
                    onClick={() => push(periodRange(p.key))}>
                    {p.label}
                  </button>
                ))}
              </div>
              <label>
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Whole month</span>
                <input className="input w-auto" type="month"
                  value={wholeMonth(current.from, current.to)}
                  onChange={(e) => e.target.value && push(monthRange(e.target.value))} />
              </label>
            </>
          )}

          {uses("groupBy") && (
            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">
                Add up by
              </span>
              <div className="flex gap-1.5">
                {GROUP_BY.map((g) => (
                  <button key={g.value} type="button"
                    onClick={() => push({ groupBy: g.value })}
                    className={`btn btn-sm h-[38px] ${
                      (current.groupBy ?? "day") === g.value ? "btn-primary" : "btn-ghost"}`}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {uses("session") && sessions.length > 0 && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Session</span>
              <select className="select w-auto" value={current.session ?? ""}
                onChange={(e) => push({ session: e.target.value })}>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.is_current ? " (current)" : ""}</option>
                ))}
              </select>
            </label>
          )}

          {uses("center") && showCenter && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Centre</span>
              <select className="select w-auto" value={current.center ?? ""}
                onChange={(e) => push({ center: e.target.value })}>
                <option value="">All centres</option>
                {centers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
              </select>
            </label>
          )}

          {uses("class") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Class</span>
              <select className="select w-auto" value={current.class ?? ""}
                onChange={(e) => push({ class: e.target.value })}>
                <option value="">All classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}

          {uses("role") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Staff</span>
              <select className="select w-auto" value={current.role ?? ""}
                onChange={(e) => push({ role: e.target.value })}>
                <option value="">All centre staff</option>
                <option value="teacher">Teachers only</option>
                <option value="center_manager">Centre managers only</option>
                <option value="rider">Riders only</option>
              </select>
            </label>
          )}

          {uses("enrollmentStatus") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Student status</span>
              <select className="select w-auto" value={current.enrollmentStatus ?? ""}
                onChange={(e) => push({ enrollmentStatus: e.target.value })}>
                <option value="">All students</option>
                <option value="active">Active only</option>
                <option value="suspended">Suspended</option>
                <option value="graduated">Passed out</option>
              </select>
            </label>
          )}

          {uses("offRollStatus") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Status</span>
              <select className="select w-auto" value={current.offStatus ?? ""}
                onChange={(e) => push({ offStatus: e.target.value })}>
                <option value="">Suspended, inactive and dropped</option>
                <option value="suspended">Suspended only</option>
                <option value="inactive">Inactive only</option>
                <option value="dropped">Dropped only</option>
              </select>
            </label>
          )}

          {uses("promotion") && (
            <>
              <Choice label="Figures" value={current.promoView ?? ""} onPick={(v) => push({ promoView: v, outcome: "" })}
                options={[["", "Preview: what would happen"], ["recorded", "Promoted so far"]]} />
              <Choice label="Show" value={current.promoShow ?? ""} onPick={(v) => push({ promoShow: v })}
                options={[["", "Totals by centre"], ["students", "Each student"]]} />
              <Choice label="Section" value={current.section ?? ""} onPick={(v) => push({ section: v })}
                options={[["", "Both"], ["M", "M"], ["E", "E"]]} />
              <Choice label="Outcome" value={current.outcome ?? ""} onPick={(v) => push({ outcome: v })}
                options={current.promoView === "recorded"
                  ? [["", "Any outcome"], ["promote", "Promoted"], ["retain", "Retained"], ["graduate", "Graduated"]]
                  : [["", "Any outcome"], ["promote", "Moving up"], ["retain", "Repeating"], ["graduate", "Graduating"], ["hold", "On hold"]]} />
              <Choice label="Decided by" value={current.basis ?? ""} onPick={(v) => push({ basis: v })}
                options={[["", "Anything"], ["result", "Exam result"], ["no_result", "No marks on record"], ["manual", "Set by hand"]]} />
            </>
          )}

          {uses("wasStatus") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Was</span>
              <select className="select w-auto" value={current.wasStatus ?? ""}
                onChange={(e) => push({ wasStatus: e.target.value })}>
                <option value="">Any status</option>
                <option value="suspended">Suspended</option>
                <option value="dropped">Dropped out</option>
                <option value="inactive">Inactive</option>
                <option value="graduated">Passed out</option>
                {active?.key === "recovered-students" && <option value="unrecorded">Not recorded</option>}
              </select>
            </label>
          )}

          {uses("month") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Since month</span>
              <select className="select w-auto" value={current.month ?? ""}
                onChange={(e) => push({ month: e.target.value })}>
                <option value="">All months</option>
                {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </label>
          )}

          {uses("term") && (
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">Term</span>
              <select className="select w-auto" value={current.term ?? ""}
                onChange={(e) => push({ term: e.target.value })}>
                <option value="">All terms</option>
                <option value="1">Term 1 (Apr–Jun)</option>
                <option value="2">Term 2 (Jul–Oct)</option>
                <option value="3">Term 3 (Nov–Jan)</option>
              </select>
            </label>
          )}
        </div>
      </Card>
    </div>
  );
}
