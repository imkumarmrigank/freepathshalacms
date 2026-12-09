import { conductLabel, grade } from "@/lib/exam-meta";
import type { ReportCardData } from "@/lib/report-card";

/** "Hindi (Written)" and "Hindi Oral" are the Hindi subject; GK and Maths have two names. */
function baseSubject(subject: string) {
  const m = subject.trim().match(/^(.*?)\s*(?:\(\s*(?:written|oral)\s*\)|\s(?:written|oral))$/i);
  const base = (m ? m[1] : subject).trim();
  const k = base.toLowerCase();
  return k === "general knowledge" ? "GK" : k === "mathematics" ? "Maths" : base;
}

const pctOf = (got: number, max: number) => (max > 0 ? (got / max) * 100 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A few plain-language remarks for the foot of the progress report, written
 * from the child's own marks, attendance and activity ratings — nothing the
 * teacher has not already entered. Returns nothing at all when there are no
 * marks, rather than inventing a remark.
 */
export function autoRemarks(data: ReportCardData): string[] {
  const out: string[] = [];
  const sat = data.tests.filter((t) => t.graded > 0 && t.max > 0);
  if (sat.length === 0) return out;

  // ---- overall
  const overall = data.overallPct ?? 0;
  if (overall >= 90) out.push(`Outstanding work this session (${round1(overall)}%, grade ${grade(overall)}). Keep it up.`);
  else if (overall >= 75) out.push(`Very good performance (${round1(overall)}%, grade ${grade(overall)}).`);
  else if (overall >= 60) out.push(`Good performance (${round1(overall)}%, grade ${grade(overall)}); steady practice can lift it further.`);
  else if (overall >= 40) out.push(`Satisfactory (${round1(overall)}%, grade ${grade(overall)}); regular practice at home will help.`);
  else out.push(`Needs extra support (${round1(overall)}%, grade ${grade(overall)}); regular practice at home and a word with the class teacher is advised.`);

  // ---- direction across the year
  if (sat.length >= 2) {
    const first = pctOf(sat[0].obtained, sat[0].max);
    const last = pctOf(sat[sat.length - 1].obtained, sat[sat.length - 1].max);
    if (last - first >= 10) out.push("Marks have improved over the year.");
    else if (first - last >= 10) out.push("Marks have dipped since the earlier tests; needs attention.");
  }

  // ---- strongest and weakest subject, over every test
  const subj = new Map<string, { got: number; max: number }>();
  for (const t of sat) for (const p of t.papers) {
    if (p.obtained === null) continue;
    const b = baseSubject(p.subject);
    const cur = subj.get(b) ?? { got: 0, max: 0 };
    cur.got += p.obtained; cur.max += p.max;
    subj.set(b, cur);
  }
  const ranked = [...subj.entries()].map(([name, v]) => ({ name, pct: pctOf(v.got, v.max) }))
    .sort((a, b) => b.pct - a.pct);
  if (ranked.length >= 2) {
    const best = ranked[0], worst = ranked[ranked.length - 1];
    if (best.pct >= 60 && best.pct - worst.pct >= 10) out.push(`Strongest in ${best.name}.`);
    if (worst.pct < 50 && best.pct - worst.pct >= 10) out.push(`Needs more practice in ${worst.name}.`);
  }

  // ---- activities and conduct
  const co = new Map<string, number[]>();
  for (const t of data.tests) for (const p of t.co) {
    if (p.obtained === null) continue;
    const key = p.subject.trim();
    co.set(key, [...(co.get(key) ?? []), pctOf(p.obtained, p.max)]);
  }
  const strong: string[] = [], weak: string[] = [];
  for (const [name, list] of co) {
    const avg = list.reduce((a, b) => a + b, 0) / list.length;
    const label = conductLabel(avg, 100);
    if (label === "Excellent") strong.push(name);
    else if (label === "Needs attention") weak.push(name);
  }
  if (strong.length) out.push(`Shows excellent involvement in ${strong.join(", ")}.`);
  if (weak.length) out.push(`${weak.join(", ")} needs attention and encouragement.`);

  // ---- attendance
  const a = data.attendance.pct;
  if (a !== null && data.attendance.marked > 0) {
    if (a >= 90) out.push(`Very regular in attendance (${round1(a)}%).`);
    else if (a >= 75) out.push(`Attendance is satisfactory (${round1(a)}%).`);
    else out.push(`Attendance is low (${round1(a)}%); coming to class every day will help the learning.`);
  }
  return out;
}
