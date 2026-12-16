import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { currentSession } from "@/lib/queries";
import { today } from "@/lib/format";
import {
  BASIS_LABEL, byCentre, OUTCOME_LABEL, promotionRows, readFilter, RECORDED_LABEL,
} from "@/lib/promotion-summary";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;          // not a formula when opened in a spreadsheet
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (user.role !== "super_admin") return new NextResponse("Forbidden", { status: 403 });

  const p = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilter(p, (await currentSession())?.id ?? 0);
  const recorded = f.view === "recorded";
  const words = recorded ? RECORDED_LABEL : OUTCOME_LABEL;
  const rows = await promotionRows(f);

  const lines: unknown[][] = p.what === "centres"
    ? [["Centre", "Students", words.promote, words.retain, words.graduate, "On hold", "Of which not marked / no marks"],
       ...byCentre(rows).map((c) => [c.center, c.total, c.promote, c.retain, c.graduate, c.hold, c.noMarks])]
    : [["Centre", "Enrolment No", "Student", "Class", "Section", "Next class", "Outcome", "Decided by",
        "Marks", "Needed to pass", "Date moved", "Moved by", "Reason"],
       ...rows.map((r) => [r.center, r.enrollmentNo, r.student, r.fromClass, r.section, r.toClass,
         words[r.outcome], BASIS_LABEL[r.basis], r.obtained, r.passMark, r.movedOn, r.movedBy, r.reason])];

  const name = `promotion-${recorded ? "recorded" : "preview"}-${p.what === "centres" ? "centres" : "students"}-${today()}.csv`;
  // the byte-order mark lets Excel read Hindi names correctly
  return new NextResponse("﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}
