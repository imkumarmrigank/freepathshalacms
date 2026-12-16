import "server-only";
import { one } from "./db";
import { currentSession } from "./queries";

/** True for a session that ended before the current one began. */
export async function sessionIsPast(sessionId: number): Promise<boolean> {
  const cur = await currentSession();
  if (!cur || sessionId === cur.id) return false;
  const s = await one<{ sequence: number }>(
    "SELECT sequence FROM academic_sessions WHERE id = $1", [sessionId]);
  return Boolean(s && s.sequence < cur.sequence);
}

/**
 * Who counts as on the roll of a session. In the running session it is the
 * active children. Once a year has been closed its enrolments read
 * 'completed', and those children are that year's roll, whatever they have
 * gone on to do since.
 */
export function onRoll(past: boolean, e = "e", s = "s") {
  return past
    ? `(${e}.status = 'completed' OR (${e}.status = 'active' AND ${s}.status = 'active'))`
    : `${e}.status = 'active' AND ${s}.status = 'active'`;
}
