/**
 * Turns a failure into a sentence the person at the screen can act on.
 *
 * Messages the app raises on purpose ("Choose a reason for 2 students") pass
 * through. Database errors never do: their wording names tables and rules and
 * means nothing to a centre. The original is logged for whoever has to fix it.
 */
const RULES: Record<string, string> = {
  centers_geofence_radius_range: "The check-in radius must be between 20 and 100 metres.",
  users_role_check: "This role is not enabled in the system yet. Please choose another role, or ask your administrator.",
  media_size: "The file must be 3 MB or smaller.",
  exams_pass_within_max: "Pass marks cannot be more than the maximum marks.",
  calendar_events_dates: "The end date cannot be before the start date.",
  leave_dates: "The end date cannot be before the start date.",
};

export function humanError(err: unknown, fallback: string): string {
  const e = err as { message?: string; errno?: number; sqlState?: string; code?: string } | null;
  const message = e?.message ?? "";
  const network = /ECONN|ETIMEDOUT|EPIPE|PROTOCOL_/.test(e?.code ?? "")
    || /connection (is )?closed|Connection lost|server has gone away/i.test(message);

  // not from the database: a sentence the app wrote itself
  if (!e?.errno && !e?.sqlState && !network) return message || fallback;

  console.error(`${fallback} —`, err);
  const rule = Object.keys(RULES).find((name) => message.includes(name));
  if (rule) return RULES[rule];
  if (network) return `${fallback} The system could not reach the database. Please try again in a minute.`;
  switch (e?.errno) {
    case 1062: return `${fallback} A record with the same details already exists.`;
    case 3819: case 4025: return `${fallback} One of the values is not allowed. Please check what you entered.`;
    case 1048: case 1364: return `${fallback} A required field is empty.`;
    case 1406: case 1264: return `${fallback} One of the entries is too long or too large.`;
    case 1292: case 1366: return `${fallback} A date or number is not in the correct format.`;
    case 1451: return `${fallback} Other records still depend on this one, so it cannot be removed.`;
    case 1452: return `${fallback} Something it refers to no longer exists. Reload the page and try again.`;
    case 1205: case 1213: return `${fallback} Someone else was saving at the same time. Please try again.`;
    case 1969: case 3024: return `${fallback} It took too long. Please try again, or choose a smaller date range.`;
    default: return `${fallback} Please try again. If it keeps happening, tell your administrator.`;
  }
}
