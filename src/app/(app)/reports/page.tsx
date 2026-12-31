import Link from "next/link";
import { termsFor } from "@/lib/term-dates-db";
import { labelsFor } from "@/lib/term-calendar";
import { today, toISODate } from "@/lib/format";
import { requireFeature } from "@/lib/auth";
import { centersForUser, currentSession, listClasses, listSessions } from "@/lib/queries";
import { Alert, Card, Empty, PageHeader } from "@/components/ui";
import { REPORTS } from "@/lib/report-meta";
import { promotionFilter, runReport, type ReportParams, type ReportResult } from "@/lib/reports";
import { promotionRows } from "@/lib/promotion-summary";
import PromotionStudents from "@/components/PromotionStudents";
import { IconDownload } from "@/components/icons";
import ReportPicker from "./ReportPicker";
import Pager from "@/components/Pager";
import { pageFrom, pageWindow } from "@/lib/paginate";
import { isGlobalRole } from "@/lib/roles";
import { humanError } from "@/lib/human-error";

const PREVIEW_ROWS = 60;

/** An uploaded photograph or scan: the picture itself, or a link to open the file. */
function FileCell({ kind, value, label }: { kind: "photo" | "file"; value: string; label: string }) {
  if (!value.startsWith("/")) return <>{value}</>;
  if (kind === "photo")
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={value} alt={label} loading="lazy" width={48} height={48}
      className="h-12 w-12 min-w-12 cursor-zoom-in rounded-[8px] object-cover" />;
  return <a href={value} target="_blank" rel="noreferrer"
    className="whitespace-nowrap text-[var(--brand)] underline">Open file</a>;
}

export default async function ReportsPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("reports");
  const sp = await searchParams;
  const [centers, classes, sessions, cur] = await Promise.all([
    centersForUser(user), listClasses(), listSessions(), currentSession(),
  ]);

  const available = REPORTS.filter((r) => !r.roles || r.roles.includes(user.role));
  const reportKey = sp.report && available.some((r) => r.key === sp.report)
    ? sp.report : available[0].key;

  const monthAgo = new Date();
  monthAgo.setDate(monthAgo.getDate() - 30);

  const params: ReportParams = {
    from: sp.from || toISODate(monthAgo),
    to: sp.to || today(),
    centerId: Number(sp.center) || null,
    classId: Number(sp.class) || null,
    sessionId: Number(sp.session) || cur?.id || sessions[0]?.id || 0,
    role: sp.role || null,
    groupBy: sp.groupBy || null,
    enrollmentStatus: sp.enrollmentStatus || null,
    term: Number(sp.term) || null,
    month: /^[0-9]{4}-[0-9]{2}$/.test(sp.month ?? "") ? sp.month! : null,
    offStatus: sp.offStatus || null,
    wasStatus: sp.wasStatus || null,
    promoView: sp.promoView || null,
    promoShow: sp.promoShow || null,
    section: sp.section || null,
    outcome: sp.outcome || null,
    basis: sp.basis || null,
  };

  let result: ReportResult | null = null;
  let error: string | null = null;
  try {
    result = await runReport(reportKey, params, user);
  } catch (err) {
    error = humanError(err, "Could not run this report.");
  }

  const qs = new URLSearchParams({
    report: reportKey,
    from: params.from,
    to: params.to,
    session: String(params.sessionId),
    ...(params.groupBy ? { groupBy: params.groupBy } : {}),
    ...(params.centerId ? { center: String(params.centerId) } : {}),
    ...(params.classId ? { class: String(params.classId) } : {}),
    ...(params.role ? { role: params.role } : {}),
    ...(params.enrollmentStatus ? { enrollmentStatus: params.enrollmentStatus } : {}),
    ...(params.term ? { term: String(params.term) } : {}),
    ...(params.month ? { month: params.month } : {}),
    ...(params.offStatus ? { offStatus: params.offStatus } : {}),
    ...(params.wasStatus ? { wasStatus: params.wasStatus } : {}),
    ...(params.promoView ? { promoView: params.promoView } : {}),
    ...(params.promoShow ? { promoShow: params.promoShow } : {}),
    ...(params.section ? { section: params.section } : {}),
    ...(params.outcome ? { outcome: params.outcome } : {}),
    ...(params.basis ? { basis: params.basis } : {}),
  }).toString();

  const children = reportKey === "promotion-report" && result
    ? await promotionRows(promotionFilter(params)) : null;

  // The whole report is already in memory; the table shows it a page at a time.
  // Downloading still gives every row, since the export builds its own query.
  const pg = pageFrom(sp, PREVIEW_ROWS);
  const total = result?.rows.length ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PREVIEW_ROWS));
  if (pg.page > lastPage) { pg.page = lastPage; pg.offset = (lastPage - 1) * PREVIEW_ROWS; }
  const pageRows = result ? result.rows.slice(pg.offset, pg.offset + PREVIEW_ROWS) : [];
  const win = result ? pageWindow(pg, pageRows.length, total) : null;

  // the term names of the session being reported on
  const termSession = sessions.find((x) => x.id === params.sessionId);
  const termNames = (termSession ? await termsFor(termSession) : labelsFor(false)).terms;

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Pick a report, set the period, and download it as Excel"
        right={
          result && result.rows.length > 0 ? (
            <>
              <Link href={`/api/reports/export?${qs}`} className="btn btn-primary" prefetch={false}>
                <IconDownload className="h-4 w-4" /> Download Excel
              </Link>
              <Link href={`/api/reports/export?${qs}&format=csv`} className="btn btn-ghost" prefetch={false}>
                CSV
              </Link>
            </>
          ) : undefined
        }
      />

      <ReportPicker
        available={available}
        centers={centers}
        classes={classes}
        termNames={termNames}
        sessions={sessions}
        showCenter={isGlobalRole(user.role)}
        current={{ ...sp, report: reportKey, from: params.from, to: params.to,
          session: String(params.sessionId),
          ...(params.term ? { term: String(params.term) } : {}) }}
      />

      {error && <Alert kind="bad">{error}</Alert>}

      {result && (
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <h2 className="text-[15px] font-semibold">{result.title}</h2>
              <p className="text-[13px] text-[var(--muted)]">{result.subtitle}</p>
            </div>
            <span className="text-[13px] text-[var(--muted)]">
              {result.rows.length.toLocaleString("en-IN")} row{result.rows.length === 1 ? "" : "s"}
              {win && win.pages > 1 &&
                ` · showing ${win.first.toLocaleString("en-IN")}–${win.last.toLocaleString("en-IN")}`}
            </span>
          </div>

          {result.rows.length === 0 ? (
            <Empty title="Nothing to show"
              hint="No records match these filters. Try a wider period or a different centre." />
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    {result.columns.map((c) => (
                      <th key={c.key} className={c.numeric ? "text-right" : ""}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, i) => (
                    <tr key={i}>
                      {result.columns.map((c) => (
                        <td key={c.key}
                          className={c.numeric ? "whitespace-nowrap text-right tabular-nums"
                            : c.long ? "min-w-[280px] whitespace-pre-wrap"
                            // a very wide report scrolls sideways; wrapping it only makes tall rows
                            : result.columns.length > 40 ? "whitespace-nowrap" : ""}>
                          {row[c.key] === null || row[c.key] === undefined || row[c.key] === ""
                            ? <span className="text-[var(--faint)]">—</span>
                            : c.media ? <FileCell kind={c.media} value={String(row[c.key])} label={c.label} />
                            : String(row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {win && win.pages > 1 && (
            <Pager page={pg.page} pages={win.pages} first={win.first} last={win.last}
              total={win.total} unit="row" />
          )}
        </Card>
      )}

      {/* the promotion report also opens into the children behind it; a result
          exists only if this reader was allowed to run it */}
      {result && children && (
        <>
          <h2 className="mb-2 mt-6 text-[15px] font-semibold">Students, centre by centre</h2>
          <PromotionStudents key={qs} rows={children} sessionId={params.sessionId}
            recorded={params.promoView === "recorded"} />
        </>
      )}
    </>
  );
}
