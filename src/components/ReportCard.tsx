import { Fragment } from "react";
import Brand from "@/components/Brand";
import { fmtDate, fullName } from "@/lib/format";
import { conductLabel, grade } from "@/lib/exam-meta";
import type { ReportCardData } from "@/lib/report-card";
import RecoveredMark from "@/components/Recovered";
import ResultsGrid, { termLabel } from "@/components/ResultsGrid";
import { autoRemarks } from "@/lib/report-remarks";

/** On paper the conduct list shows this many rows, to keep the card to one sheet. */
const CO_ROWS_IN_PRINT = 4;

const cell = "border border-[#e5e7eb] px-2.5 py-1.5";
const headCell =
  "border border-[#e5e7eb] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]";

function Head({ labels, rightFrom }: { labels: string[]; rightFrom: number }) {
  return (
    <thead>
      <tr className="bg-[#fafaff]">
        {labels.map((h, i) => (
          <th key={h} className={`${headCell} ${i >= rightFrom ? "text-right" : "text-left"}`}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** One student's progress report, laid out for A4. */
export default function ReportCard({ data }: { data: ReportCardData }) {
  const { student, enrollment, tests, totalObtained, totalMax, overallPct, anyGraded,
    anyCo, attendance } = data;

  const centreLines = [
    student.center_address,
    [student.center_area, student.center_city].filter(Boolean).join(", "),
    [student.center_state, student.center_pincode].filter(Boolean).join(" "),
  ].filter((l) => l && l.trim() !== "");

  // Every test the class sat, not only the ones this child scored in. A term
  // where a child was absent is part of their record — dropping it silently
  // made April and May disappear from a card and left the year looking shorter
  // than it was.
  const graded = tests;
  const remarks = autoRemarks(data);
  const coCount = tests.reduce(
    (n, t) => n + t.co.filter((p) => p.obtained !== null || p.isAbsent).length, 0);

  // Subjects down the page, every term across it, on one grid. Each cell
  // carries its own maximum because the terms are not marked on one scale — a
  // monthly is out of 10 and the August final out of 50, and a bare "39" would
  // mean nothing without knowing which.

  return (
    <div className="sheet report-sheet card card-pad bg-white"
      style={{ maxWidth: 1120, margin: "0 auto" }}>
      {/* ------------------------------------------------------------ letterhead */}
      <div className="rc-head grid items-center gap-6 border-b-2 border-[var(--brand)] pb-4
        [grid-template-columns:1fr_auto_1fr]">
        <Brand size="md" />
        {/* the title belongs between the two marks of identity, not under them */}
        <div className="text-center">
          <h1 className="text-[20px] font-semibold tracking-[-0.01em]">Progress Report</h1>
          <p className="text-[13px] text-[var(--muted)]">
            Academic session {enrollment?.session_name ?? "\u2014"}
          </p>
        </div>
        <div className="text-right text-[12px] leading-relaxed text-[var(--muted)]">
          <div className="text-[15px] font-semibold text-[var(--text)]">{student.center_name}</div>
          <div className="text-[11px] uppercase tracking-[0.08em]">
            Centre code {student.center_code}
          </div>
          {centreLines.map((l) => <div key={l} className="rc-extra">{l}</div>)}
          {student.center_phone && <div className="rc-extra">Phone: {student.center_phone}</div>}
        </div>
      </div>


      {/* -------------------------------------------------------- student details */}
      <div className="rc-details flex items-start gap-4">
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {([
            [["Student name", <>{fullName(student)}<RecoveredMark id={student.id} /></>], ["Enrolment no.", student.enrollment_no]],
            [["Class", enrollment
                ? `${enrollment.class_name}${enrollment.section ? ` · ${enrollment.section}` : ""}`
                : "Not enrolled"],
             ["Roll no.", enrollment?.roll_no ?? "—"]],
            [["Father's name", student.father_name ?? "—"],
             ["Mother's name", student.mother_name ?? "—"]],
            [["Date of birth", student.dob ? fmtDate(student.dob) : "—"],
             ["Admitted on", fmtDate(student.admission_date)]],
          ] as [string, string | number][][]).map((pair, i) => (
            <tr key={i}>
              {pair.map(([label, value]) => (
                <Fragment key={label}>
                  <td className={`w-[16%] ${cell} bg-[#fafaff] text-[var(--muted)]`}>{label}</td>
                  <td className={`w-[34%] ${cell} font-medium`}>{value}</td>
                </Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {student.photo_media_id && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/media/${student.photo_media_id}`} alt={fullName(student)}
          width={96} height={116}
          className="flex-none rounded-[6px] border border-[#e5e7eb] object-cover"
          style={{ width: 96, height: 116 }} />
      )}
      </div>

      {/* ---------------------------------------------------------------- results */}
      <h2 className="rc-h2 rc-results-h mb-2 mt-6 text-[14px] font-semibold">Test results</h2>
      {!anyGraded ? (
        <p className="rounded-[9px] bg-[#fafaff] px-3.5 py-3 text-[13px] text-[var(--muted)]">
          No test results have been recorded for this session yet.
        </p>
      ) : (
        <>
          <ResultsGrid tests={graded} sessionStart={data.sessionStart} sessionEnd={data.sessionEnd} />
        </>
      )}

      {/* ------------- the three summaries, side by side across the sheet ------- */}
      <div className="rc-summaries mt-6 grid gap-5 md:grid-cols-3">
        {/* --------------------------------------------------------- the year */}
        <div>
          <h2 className="rc-h2 mb-2 text-[14px] font-semibold">Overall</h2>
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Marks obtained</td>
                <td className={`${cell} text-right font-medium tabular-nums`}>{totalObtained}</td>
              </tr>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Out of</td>
                <td className={`${cell} text-right font-medium tabular-nums`}>{totalMax}</td>
              </tr>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Percentage</td>
                <td className={`${cell} text-right font-medium tabular-nums`}>
                  {overallPct === null ? "\u2014" : `${overallPct}%`}
                </td>
              </tr>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Grade</td>
                <td className={`${cell} text-right font-semibold`}>
                  {overallPct === null ? "\u2014" : grade(overallPct)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ------------------------------------------- activities and conduct */}
        <div>
          <h2 className="rc-h2 mb-2 text-[14px] font-semibold">Activities &amp; conduct</h2>
          {anyCo ? (
            <table className="w-full border-collapse text-[12.5px]">
              <Head labels={["Test", "Mark", "Reading"]} rightFrom={1} />
              <tbody>
                {tests.flatMap((t) =>
                  t.co
                    .filter((p) => p.obtained !== null || p.isAbsent)
                    .map((p) => ({ t, p })),
                ).map(({ t, p }, n) => (
                      <tr key={`${t.key}-${p.subject}`} className={n >= CO_ROWS_IN_PRINT ? "rc-co-extra" : ""}>
                        <td className={cell}>{termLabel(t)}</td>
                        <td className={`${cell} text-right tabular-nums`}>
                          {p.isAbsent ? "Ab" : `${p.obtained}/${p.max}`}
                        </td>
                        <td className={`${cell} text-right font-medium`}>
                          {p.isAbsent ? "\u2014" : conductLabel(p.obtained, p.max) ?? "\u2014"}
                        </td>
                      </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="rounded-[9px] bg-[#fafaff] px-3.5 py-3 text-[12.5px] text-[var(--muted)]">
              Nothing recorded this session.
            </p>
          )}
          {remarks.length > 0 && (
            <div className="rc-remarks mt-2 rounded-[9px] bg-[#fafaff] px-3 py-2 text-[12px] leading-snug">
              <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]">Remarks</div>
              {remarks.join(" ")}
            </div>
          )}
          <p className="rc-note mt-1.5 text-[11.5px] leading-snug text-[var(--muted)]">
            Kept out of the marks total above.
            {coCount > CO_ROWS_IN_PRINT && (
              <span className="rc-more"> + {coCount - CO_ROWS_IN_PRINT} more on the student&apos;s page.</span>
            )}
          </p>
        </div>

        {/* ------------------------------------------------------- attendance */}
        <div>
          <h2 className="rc-h2 mb-2 text-[14px] font-semibold">Attendance</h2>
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Days marked</td>
                <td className={`${cell} text-right font-medium tabular-nums`}>{attendance.marked}</td>
              </tr>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Days present</td>
                <td className={`${cell} text-right font-medium tabular-nums`}>{attendance.present}</td>
              </tr>
              <tr>
                <td className={`${cell} bg-[#fafaff] text-[var(--muted)]`}>Attendance</td>
                <td className={`${cell} text-right font-semibold tabular-nums`}>
                  {attendance.pct === null ? "\u2014" : `${attendance.pct}%`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ------------------------------------------------------------- signatures */}
      <div className="rc-sign mt-12 grid grid-cols-3 gap-8 text-center text-[12px] text-[var(--muted)]">
        {["Class teacher", "Centre manager", "Parent / guardian"].map((role) => (
          <div key={role}>
            <div className="mb-1.5 border-t border-[#9a9ab0]" />
            {role}
          </div>
        ))}
      </div>

      <p className="rc-foot mt-8 text-center text-[11px] text-[var(--faint)]">
        Generated on {fmtDate(new Date())} · Pehchaan · {student.center_name}
      </p>
    </div>
  );
}
