"use client";
import { useState, useTransition } from "react";
import { Card } from "@/components/ui";
import { tickItem } from "./actions";
import { fmtDate } from "@/lib/format";

export type MyLine = {
  id: number; className: string; subject: string; text: string; due: string; done: boolean;
  group: "overdue" | "week" | "next";
};

const GROUPS = [
  { key: "overdue", title: "Overdue", hint: "Should have been finished before today" },
  { key: "week", title: "This week", hint: "To finish by Sunday" },
  { key: "next", title: "Coming up", hint: "The two weeks after" },
] as const;

export default function MyPlan({ lines, centerId }: { lines: MyLine[]; centerId: number }) {
  const [changed, setChanged] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const isDone = (l: MyLine) => changed[l.id] ?? l.done;

  const toggle = (id: number, next: boolean) => {
    setChanged((c) => ({ ...c, [id]: next }));
    setError(null);
    const body = new FormData();
    body.set("item_id", String(id));
    body.set("done", next ? "1" : "0");
    body.set("center_id", String(centerId));
    start(async () => {
      const res = await tickItem(null, body);
      if (res?.error) {
        setChanged((c) => ({ ...c, [id]: !next }));
        setError(res.error);
      }
    });
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-[13px] text-[#b91c1c]">{error}</p>}
      {GROUPS.map((g) => {
        const list = lines.filter((l) => l.group === g.key);
        if (list.length === 0) return null;
        const left = list.filter((l) => !isDone(l)).length;
        return (
          <Card key={g.key} pad={false}>
            <div className="border-b border-[var(--border)] px-5 py-3">
              <h2 className={`text-[14px] font-semibold ${g.key === "overdue" && left ? "text-[#b91c1c]" : ""}`}>
                {g.title} · {left} left
              </h2>
              <p className="text-[12.5px] text-[var(--muted)]">{g.hint}</p>
            </div>
            <ul className={g.key === "overdue" ? "max-h-[420px] overflow-y-auto" : ""}>
              {list.map((l) => (
                <li key={l.id} className="border-t border-[#f1f1f6] first:border-0">
                  <label className="flex cursor-pointer items-start gap-3 px-5 py-3 hover:bg-[#fafafd]">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[var(--brand)]"
                      checked={isDone(l)} onChange={(e) => toggle(l.id, e.target.checked)} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[13.5px] leading-relaxed ${
                        isDone(l) ? "text-[var(--muted)] line-through" : ""}`}>{l.text}</span>
                      <span className="text-[12px] text-[var(--muted)]">
                        {l.className} · {l.subject} · by {fmtDate(l.due)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
