import "server-only";
import { query } from "./db";
import type { PoolClient } from "@/lib/db";

export type Match = {
  id: number; enrollment_no: string; admission_no: string | null;
  name: string; class_name: string | null; center_name: string;
  matched_on: string;
};

const digits = (v: string | null | undefined) =>
  v ? v.replace(/\D/g, "") || null : null;

/**
 * Children already on the roll who share an Aadhaar with the one being admitted.
 *
 * A shared parent Aadhaar almost always means a brother or sister — families
 * here give the same number for every child — so this is a question to ask, not
 * a reason to refuse. A shared Aadhaar on the child's own record is different:
 * that is either the same child twice, or a parent's number typed into the
 * child's box, and both are worth stopping for.
 */
export async function aadhaarMatches(p: {
  aadhaar?: string | null;
  fatherAadhaar?: string | null;
  motherAadhaar?: string | null;
  guardianAadhaar?: string | null;
  excludeId?: number | null;
}): Promise<Match[]> {
  const own = digits(p.aadhaar);
  const parents = [digits(p.fatherAadhaar), digits(p.motherAadhaar), digits(p.guardianAadhaar)]
    .filter((x): x is string => Boolean(x));
  if (!own && parents.length === 0) return [];

  return query<Match>(
    `SELECT s.id, s.enrollment_no, s.admission_no,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
            max(cl.name) AS class_name, ce.name AS center_name,
            CASE
              WHEN $1::text IS NOT NULL AND s.aadhaar_number = $1 THEN 'the same child Aadhaar'
              ELSE 'the same parent Aadhaar'
            END AS matched_on
       FROM students s
       JOIN centers ce ON ce.id = s.center_id
       LEFT JOIN enrollments e ON e.student_id = s.id
       LEFT JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE ($3::bigint IS NULL OR s.id <> $3)
        AND (
          ($1::text IS NOT NULL AND s.aadhaar_number = $1)
          OR (array_length($2::text[], 1) > 0 AND (
                s.father_aadhaar_number = ANY($2)
             OR s.mother_aadhaar_number = ANY($2)
             OR s.guardian_aadhaar_number = ANY($2)))
        )
      GROUP BY s.id, s.enrollment_no, s.admission_no, s.first_name, s.last_name, ce.name, s.aadhaar_number
      ORDER BY s.id DESC`,
    [own, parents, p.excludeId ?? null],
  );
}

/** Records a pair once, whichever way round it arrives. */
export async function linkSiblings(
  client: PoolClient, a: number, b: number, byUserId: number,
) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  if (lo === hi) return;
  await client.query(
    `INSERT INTO student_siblings (student_a, student_b, confirmed_by)
     VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
    [lo, hi, byUserId],
  );
}

/** A child's brothers and sisters, for their page. */
export async function siblingsOf(studentId: number) {
  return query<{ id: number; enrollment_no: string; name: string; class_name: string | null }>(
    `SELECT s.id, s.enrollment_no,
            trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
            cl.name AS class_name
       FROM student_siblings sb
       JOIN students s ON s.id = CASE WHEN sb.student_a = $1 THEN sb.student_b ELSE sb.student_a END
       LEFT JOIN enrollments e ON e.student_id = s.id
       LEFT JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE sb.student_a = $1 OR sb.student_b = $1
      ORDER BY s.first_name`,
    [studentId],
  );
}

/**
 * Brothers and sisters of the row's student, for a list that already joins
 * `students s`. Left-joined as `sib`, it adds `sib.n` and `sib.names`.
 *
 * Two children count as siblings when the admission clerk confirmed it, when
 * they share a parent's Aadhaar — families here give the same number for every
 * child — or when they share a phone and a parent's name. Only children still
 * on the roll are counted: the point of the mark is that the teacher in front
 * of this child has the other one too.
 */
const SIBLING_MATCH = `x.id <> s.id AND x.status = 'active'
                AND (
                  EXISTS (SELECT 1 FROM student_siblings sb
                           WHERE (sb.student_a = s.id AND sb.student_b = x.id)
                              OR (sb.student_b = s.id AND sb.student_a = x.id))
                  OR (NULLIF(s.father_aadhaar_number, '') IS NOT NULL
                      AND x.father_aadhaar_number = s.father_aadhaar_number)
                  OR (NULLIF(s.mother_aadhaar_number, '') IS NOT NULL
                      AND x.mother_aadhaar_number = s.mother_aadhaar_number)
                  OR (NULLIF(s.guardian_aadhaar_number, '') IS NOT NULL
                      AND x.guardian_aadhaar_number = s.guardian_aadhaar_number)
                  OR (NULLIF(s.primary_phone, '') IS NOT NULL
                      AND x.primary_phone = s.primary_phone
                      AND (
                        (NULLIF(btrim(s.father_name), '') IS NOT NULL
                         AND lower(btrim(x.father_name)) = lower(btrim(s.father_name)))
                        OR (NULLIF(btrim(s.mother_name), '') IS NOT NULL
                            AND lower(btrim(x.mother_name)) = lower(btrim(s.mother_name)))))
                )`;

const SIBLING_LABEL = `trim(x.first_name || ' ' || COALESCE(x.last_name, '')) || COALESCE(' · ' || cl2.name, '')`;

/** How many brothers and sisters. A correlated subquery, so no join is needed. */
export const SIBLING_COUNT = `(SELECT count(*) FROM students x WHERE ${SIBLING_MATCH})`;

/** Their names with class, "Asha · Class 2, Ravi · KG". */
export const SIBLING_NAMES = `(SELECT string_agg(${SIBLING_LABEL}, ', ' ORDER BY ${SIBLING_LABEL})
           FROM students x
           LEFT JOIN enrollments e2 ON e2.student_id = x.id AND e2.status = 'active'
                AND e2.session_id = (SELECT id FROM academic_sessions WHERE is_current LIMIT 1)
           LEFT JOIN class_levels cl2 ON cl2.id = e2.class_level_id
          WHERE ${SIBLING_MATCH})`;

/**
 * Kept so every list can still write ${SIBLING_JOIN} in its FROM clause: the two
 * columns below are now correlated subqueries on `s`, so there is nothing to join.
 * MariaDB has no LATERAL join.
 */
export const SIBLING_JOIN = ``;

/** The two columns for a list that already joins `students s`. */
export const SIBLING_COLS = `${SIBLING_COUNT} AS sibling_count, ${SIBLING_NAMES} AS sibling_names`;

/**
 * For long, paged lists. The brothers-and-sisters match compares a child with every other child, so
 * running it for every row of a list that also counts its total (every child on the roll) takes tens
 * of seconds. A list selects ${SIBLING_STUB} instead and calls fillSiblings() on the page it got back,
 * so the match only runs for the rows on screen.
 */
export const SIBLING_STUB = `0 AS sibling_count, NULL AS sibling_names, s.id AS sibling_sid`;

export async function fillSiblings<T extends object>(rows: T[]): Promise<T[]> {
  const sids = [...new Set(rows.map((r) => Number((r as any).sibling_sid)).filter(Boolean))];
  if (!sids.length) return rows;
  const found = await query<{ id: number; sibling_count: number; sibling_names: string | null }>(
    `SELECT s.id, ${SIBLING_COLS} FROM students s WHERE s.id = ANY($1::bigint[])`,
    [sids],
  );
  const by = new Map(found.map((x) => [Number(x.id), x]));
  for (const r of rows) {
    const x = by.get(Number((r as any).sibling_sid));
    if (x) { (r as any).sibling_count = Number(x.sibling_count); (r as any).sibling_names = x.sibling_names; }
    delete (r as any).sibling_sid;
  }
  return rows;
}

type Kin = {
  id: number; name: string; class_name: string | null; status: string;
  fa: string | null; ma: string | null; ga: string | null; phone: string | null;
  father: string | null; mother: string | null;
};

/**
 * The same match for a whole list at once, for exports. SIBLING_COLS compares
 * every row with every child inside the database, which for the full roll runs
 * past the statement time limit. This reads the children once and matches them
 * through lookup tables instead. Keep the rules in step with SIBLING_MATCH.
 */
export async function fillAllSiblings<T extends object>(rows: T[]): Promise<T[]> {
  const [kids, links] = await Promise.all([
    query<Kin>(
      `SELECT s.id, trim(s.first_name || ' ' || COALESCE(s.last_name, '')) AS name,
              (SELECT max(cl.name) FROM enrollments e
                 JOIN academic_sessions a ON a.id = e.session_id AND a.is_current
                 JOIN class_levels cl ON cl.id = e.class_level_id
                WHERE e.student_id = s.id AND e.status = 'active') AS class_name,
              s.status,
              s.father_aadhaar_number AS fa, s.mother_aadhaar_number AS ma,
              s.guardian_aadhaar_number AS ga, s.primary_phone AS phone,
              s.father_name AS father, s.mother_name AS mother
         FROM students s`),
    query<{ student_a: number; student_b: number }>(
      "SELECT student_a, student_b FROM student_siblings"),
  ]);

  const norm = (v: string | null) => (v ?? "").trim().toLowerCase();
  const keysOf = (k: Kin) => [
    k.fa && `fa|${k.fa}`, k.ma && `ma|${k.ma}`, k.ga && `ga|${k.ga}`,
    k.phone && norm(k.father) && `pf|${k.phone}|${norm(k.father)}`,
    k.phone && norm(k.mother) && `pm|${k.phone}|${norm(k.mother)}`,
  ].filter((x): x is string => Boolean(x));

  const byId = new Map(kids.map((k) => [Number(k.id), k]));
  const byKey = new Map<string, number[]>();
  for (const k of kids) {
    if (k.status !== "active") continue;     // only children on the roll are counted
    for (const key of keysOf(k)) {
      const list = byKey.get(key);
      if (list) list.push(Number(k.id)); else byKey.set(key, [Number(k.id)]);
    }
  }
  const linked = new Map<number, number[]>();
  for (const l of links) {
    for (const [a, b] of [[l.student_a, l.student_b], [l.student_b, l.student_a]]) {
      linked.set(Number(a), [...(linked.get(Number(a)) ?? []), Number(b)]);
    }
  }

  for (const r of rows) {
    const id = Number((r as any).sibling_sid);
    delete (r as any).sibling_sid;
    const me = byId.get(id);
    if (!me) continue;
    const found = new Set<number>();
    for (const key of keysOf(me)) for (const x of byKey.get(key) ?? []) found.add(x);
    for (const x of linked.get(id) ?? []) if (byId.get(x)?.status === "active") found.add(x);
    found.delete(id);
    const names = [...found].map((x) => {
      const k = byId.get(x)!;
      return k.class_name ? `${k.name} · ${k.class_name}` : k.name;
    }).sort();
    (r as any).sibling_count = names.length;
    (r as any).sibling_names = names.length ? names.join(", ") : null;
  }
  return rows;
}

/** The same reckoning for one child, for their own page. */
export async function siblingMark(studentId: number) {
  const rows = await query<{ n: number; names: string | null }>(
    `SELECT ${SIBLING_COUNT} AS n, ${SIBLING_NAMES} AS names
       FROM students s
      WHERE s.id = $1`,
    [studentId]);
  return rows[0] ?? { n: 0, names: null };
}
