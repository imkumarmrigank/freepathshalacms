import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * The marks behind one child's promotion figure: exactly the papers the rule
 * counts (marked or absent, in the session), grouped by test.
 */
export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (user.role !== "super_admin") return new NextResponse("Forbidden", { status: 403 });

  const p = new URL(req.url).searchParams;
  const student = Number(p.get("student"));
  const session = Number(p.get("session"));
  if (!student || !session) return new NextResponse("Which student?", { status: 400 });

  const marks = await query<{
    exam_type: string; term_label: string | null; title: string; subject: string; exam_date: string;
    max_marks: string; pass_marks: string | null; marks_obtained: string | null; is_absent: boolean; optional: number;
  }>(
    `SELECT x.exam_type, x.term_label, x.title, x.subject, x.exam_date::text AS exam_date,
            x.max_marks, x.pass_marks, m.marks_obtained, m.is_absent, x.optional
       FROM exam_marks m
       JOIN exams x ON x.id = m.exam_id
      WHERE m.student_id = $1 AND x.session_id = $2
        AND (m.marks_obtained IS NOT NULL OR m.is_absent)
      ORDER BY x.exam_date, x.subject`,
    [student, session]);

  type Test = {
    name: string; date: string; obtained: number; max: number; needed: number;
    papers: { subject: string; obtained: number | null; max: number; needed: number }[];
  };
  const round = (n: number) => Math.round(n * 10) / 10;
  const tests = new Map<string, Test>();
  for (const m of marks) {
    const name = m.term_label || m.title;
    const key = `${m.exam_type}|${name.toLowerCase()}`;
    const t = tests.get(key) ?? { name, date: String(m.exam_date).slice(0, 10), obtained: 0, max: 0, needed: 0, papers: [] };
    tests.set(key, t);
    const max = Number(m.max_marks);
    const needed = m.pass_marks === null ? max / 3 : Number(m.pass_marks);
    const got = m.is_absent ? null : Number(m.marks_obtained);
    t.papers.push({ subject: m.subject, obtained: got, max, needed: round(needed) });
    if (!Number(m.optional)) { t.obtained += got ?? 0; t.max += max; t.needed += needed; }
  }
  return NextResponse.json(
    { tests: [...tests.values()].map((t) => ({ ...t, obtained: round(t.obtained), needed: round(t.needed) })) },
    { headers: { "Cache-Control": "no-store" } });
}
