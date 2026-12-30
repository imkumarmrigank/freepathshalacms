import "server-only";
import { one, query, tx } from "./db";
import { currentSession } from "./queries";
import { today } from "./format";
import { MONTHS } from "./exam-meta";
import { classPapers } from "./subject-settings-db";

/**
 * Each month's test is set up for every centre without anyone having to do it.
 *
 * April, August and December are the promotional (final) papers; every other
 * month is the monthly test. Marks follow the standard sheet in exam-meta:
 * Nursery and KG 100 / 190, Class 1 to 4 150 / 260.
 *
 * It runs the first time the app is used on or after the 1st (and from the
 * scheduled-job address), and only fills what is missing: a centre and class
 * that already has this month's test, made by hand or by an earlier run, is
 * left alone, so running it twice never makes a second set.
 */
const STARTS = "2027-01"; // the scheme begins January 2027
const PROMOTIONAL_MONTHS = new Set([4, 8, 12]);

let doneFor: string | null = null; // the month this process has already seen to
let running: Promise<number> | null = null;

export function examTypeFor(month: number) {
  return PROMOTIONAL_MONTHS.has(month) ? "promotional" : "monthly";
}

/** Create this month's papers where they are missing. Returns how many were made. */
export async function ensureMonthExams(on = today()): Promise<number> {
  const ym = on.slice(0, 7);
  if (ym < STARTS || doneFor === ym) return 0;
  if (running) return running;
  running = create(ym).finally(() => { running = null; });
  return running;
}

async function create(ym: string): Promise<number> {
  // the test belongs to the session whose dates take in the month, which in
  // January is the new year's even before its promotion has been run
  const first0 = `${ym}-01`;
  const session = await one<{ id: number }>(
    `SELECT id FROM academic_sessions WHERE $1 BETWEEN start_date AND end_date
      ORDER BY sequence DESC LIMIT 1`, [first0]) ?? await currentSession();
  if (!session) return 0;

  const month = Number(ym.slice(5, 7));
  const title = MONTHS[month - 1];
  const type = examTypeFor(month);
  const first = `${ym}-01`;
  const next = month === 12 ? `${Number(ym.slice(0, 4)) + 1}-01-01`
    : `${ym.slice(0, 4)}-${String(month + 1).padStart(2, "0")}-01`;

  const [centres, classes] = await Promise.all([
    query<{ id: number }>("SELECT id FROM centers WHERE is_active ORDER BY code"),
    query<{ id: number; name: string }>(
      `SELECT id, name FROM class_levels
        WHERE lower(name) IN ('nursery','kg','class 1','class 2','class 3','class 4')
        ORDER BY sequence`),
  ]);

  const papers = await classPapers(classes, type);

  const made = await tx(async (c) => {
    // one run at a time, even across two server processes
    await c.query("SELECT id FROM academic_sessions WHERE id = $1 FOR UPDATE", [session.id]);
    const { rows: have } = await c.query<{ center_id: number; class_level_id: number }>(
      `SELECT DISTINCT center_id, class_level_id FROM exams
        WHERE session_id = $1 AND lower(COALESCE(term_label, title)) = lower($2)
          AND exam_date >= $3 AND exam_date < $4`,
      [session.id, title, first, next]);
    const already = new Set(have.map((h) => `${h.center_id}:${h.class_level_id}`));

    let n = 0;
    for (const centre of centres) {
      for (const cls of classes) {
        if (already.has(`${centre.id}:${cls.id}`)) continue;
        for (const paper of papers.get(cls.id) ?? []) {
          await c.query(
            `INSERT INTO exams (title, exam_type, subject, center_id, session_id,
                class_level_id, exam_date, max_marks, pass_marks, optional, term_label, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$1,NULL)`,
            [title, type, paper.subject, centre.id, session.id, cls.id, first, paper.max,
             paper.pass, paper.optional ? 1 : 0]);
          n++;
        }
      }
    }
    return n;
  });

  doneFor = ym;
  if (made) console.log(`auto-exams: created ${made} ${type} papers for ${title} ${ym.slice(0, 4)}`);
  return made;
}
