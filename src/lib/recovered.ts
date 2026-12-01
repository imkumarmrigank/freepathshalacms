import "server-only";
import { cache } from "react";
import { query } from "./db";
import type { Recovery } from "./recovery-label";

export type RecoveredIndex = {
  byId: Record<string, Recovery>;
  /** enrolment number -> student id */
  idByNo: Record<string, string>;
};

export const recoveryByNo = (index: RecoveredIndex, no: string) =>
  index.byId[index.idByNo[no]] ?? null;

/**
 * Every child who is active now but has been off the roll: marked inactive,
 * suspended, dropped out or passed out, and then brought back.
 *
 * The reactivation log says what they had been. Returns made before every
 * route wrote to it are still found, because the database stamps
 * status_changed_at whenever a status changes and never for a new admission.
 * A child who has since left again is not listed: they are not recovered.
 *
 * Cached for one request, so the layout, a page and a report share one read.
 */
export const recoveries = cache(async (): Promise<RecoveredIndex> => {
  const [students, log] = await Promise.all([
    query<{ id: number; enrollment_no: string; changed_on: string | null }>(
      `SELECT s.id, s.enrollment_no,
              to_char(s.status_changed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS changed_on
         FROM students s
        WHERE s.status = 'active'
          AND (s.status_changed_at IS NOT NULL
               OR s.id IN (SELECT student_id FROM student_reactivations))`),
    query<{ student_id: number; from_status: string; reactivated_on: string }>(
      `SELECT student_id, from_status, reactivated_on::text AS reactivated_on
         FROM student_reactivations
        ORDER BY reactivated_on, id`),
  ]);

  // oldest first, so the latest return is the one left in the map
  const last = new Map(log.map((l) => [Number(l.student_id), l]));
  // Each record appears once. The index is handed to the browser, and the same
  // object under two keys is sent as a reference back into the page data, which
  // left every form that refreshes the page stuck on "Saving…".
  const index: RecoveredIndex = { byId: {}, idByNo: {} };
  for (const s of students) {
    const l = last.get(Number(s.id));
    const r: Recovery = {
      on: l ? String(l.reactivated_on).slice(0, 10) : s.changed_on,
      from: l?.from_status ?? null,
    };
    index.byId[String(s.id)] = r;
    index.idByNo[s.enrollment_no] = String(s.id);
  }
  return index;
});
