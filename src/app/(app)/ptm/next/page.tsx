import Link from "next/link";
import { canTouchCenter, requireFeature } from "@/lib/auth";
import { query } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { Alert, Card, Empty, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { getT } from "@/lib/i18n";
import { nextInQueue, ptmQueue } from "@/lib/ptm-queue";

export const metadata = { title: "Choose the next centre · Pehchaan" };

/**
 * Where a mentor lands when a centre's PTM is finished (or set aside): nothing
 * moves on to another centre until they say which.
 */
export default async function NextCentrePage({
  searchParams,
}: { searchParams: Promise<{ meeting?: string; saved?: string }> }) {
  const user = await requireFeature("ptm");
  const t = await getT();
  const sp = await searchParams;
  const session = await currentSession();
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;

  const just = Number(sp.meeting) ? await ptmQueue(Number(sp.meeting), session.id) : null;
  const done = just && canTouchCenter(user, just.center_id) ? just : null;
  const left = done ? done.students.filter((s) => !s.recorded) : [];

  const meetings = await query<{ id: number; center_id: number }>(
    `SELECT m.id, m.center_id FROM ptm_meetings m JOIN centers c ON c.id = m.center_id
      WHERE m.session_id = $1 AND m.status IN ('scheduled','ongoing')
      ORDER BY CASE WHEN m.meeting_date = CURRENT_DATE THEN 0 ELSE 1 END, c.code, m.meeting_date DESC`,
    [session.id]);
  const others = (await Promise.all(
    meetings.filter((m) => m.id !== done?.id && canTouchCenter(user, m.center_id))
      .map((m) => ptmQueue(m.id, session.id)),
  )).flatMap((q) => (q && q.students.some((s) => !s.recorded) ? [q] : []));

  return (
    <>
      <PageHeader title={t("Choose the next centre")}
        back={{ href: "/ptm/meetings", label: "Scheduled PTMs" }} />

      {done && (
        <div className="mb-5">
          <Alert kind={left.length ? "warn" : "ok"}>
            {sp.saved && <span className="mr-1">{t("Interaction recorded.")}</span>}
            <strong>{done.center_name}</strong>{" — "}
            {left.length === 0
              ? t("all {n} students are recorded.", { n: done.students.length })
              : t("{n} of {total} students are not recorded yet.", { n: left.length, total: done.students.length })}
          </Alert>
          {left.length > 0 && (
            <Link href={`/ptm/new?meeting=${done.id}&student=${left[0].id}`} className="btn btn-ghost mt-3">
              {t("Go back to the remaining students here")}
            </Link>
          )}
        </div>
      )}

      <h2 className="mb-2 text-[15px] font-semibold">{t("Which centre do you want to record next?")}</h2>
      {others.length === 0 ? (
        <Card>
          <Empty title={t("No other scheduled PTM has students left")}
            hint={t("Schedule a PTM day, or record a single interaction from a student's page.")}
            action={<Link href="/ptm/meetings" className="btn btn-primary btn-sm">{t("Scheduled PTMs")}</Link>} />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((q) => {
            const remaining = q.students.filter((s) => !s.recorded).length;
            return (
              <Card key={q.id}>
                <p className="text-[15px] font-semibold">{q.center_name}</p>
                <p className="mt-0.5 text-[13px] text-[var(--muted)]">{q.title} · {fmtDate(q.meeting_date)}</p>
                <p className="mt-1 text-[13px]">
                  {t("{n} of {total} students left", { n: remaining, total: q.students.length })}
                </p>
                <Link href={`/ptm/new?meeting=${q.id}&student=${nextInQueue(q.students, null)!.id}`}
                  className="btn btn-primary btn-sm mt-3">
                  {t("Record for this centre")}
                </Link>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
