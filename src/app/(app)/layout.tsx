import Link from "next/link";
import { redirect } from "next/navigation";
import Brand from "@/components/Brand";
import Sidebar from "@/components/Sidebar";
import MobileNav from "@/components/MobileNav";
import ChatBubble from "@/components/ChatBubble";
import Live from "@/app/(app)/messages/Live";
import BirthdayToast from "@/components/BirthdayToast";
import { latestMessageId, unreadTotal } from "@/lib/chat";
import { Avatar } from "@/components/ui";
import { IconLogout } from "@/components/icons";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { ROLE_LABEL } from "@/lib/roles";
import { overridesForRole } from "@/lib/menu-overrides";
import { switchCentre } from "./centre-actions";
import { fmtDate } from "@/lib/format";
import { dictFor, getLocale, getT } from "@/lib/i18n";
import { LocaleProvider } from "@/components/LocaleProvider";
import LanguageToggle from "@/components/LanguageToggle";
import { RecoveredProvider } from "@/components/Recovered";
import { recoveries } from "@/lib/recovered";
import ImageZoom from "@/components/ImageZoom";
import NavProgress from "@/components/NavProgress";
import KeepOnError from "@/components/KeepOnError";
import NewVersion from "@/components/NewVersion";
import { buildId } from "@/lib/build-id";
import { ensureInactiveCheck } from "@/lib/auto-inactive";
import { ensureMonthExams } from "@/lib/auto-exams";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) redirect("/login");

  // the month's tests are set up on the first visit of the month; nobody waits for it
  void ensureMonthExams().catch((e) => console.error("auto-exams:", e));
  // children who have stopped coming go off the roll, with the reason written on them
  void ensureInactiveCheck().catch((e) => console.error("auto-inactive:", e));

  // The bubble must be able to light up wherever the reader is, so the live
  // stream belongs to the shell rather than to the messages page. It resumes
  // from the newest message already written, so nothing is replayed.
  const [unread, since, birthdayKids, hiddenSet] = await Promise.all([
    unreadTotal(user.uid),
    latestMessageId(user.uid),
    query<{ name: string; center_name: string; class_name: string | null }>(
      `SELECT trim(s.first_name || ' ' || COALESCE(s.last_name,'')) AS name,
              ce.name AS center_name,
              cl.name AS class_name
         FROM students s
         JOIN centers ce ON ce.id = s.center_id
         LEFT JOIN enrollments e ON e.student_id = s.id
           AND e.id = (SELECT id FROM enrollments WHERE student_id = s.id ORDER BY id DESC LIMIT 1)
         LEFT JOIN class_levels cl ON cl.id = e.class_level_id
        WHERE s.status = 'active'
          AND to_char(s.dob, 'MM-DD') = to_char(CURRENT_DATE, 'MM-DD')
        ORDER BY ce.name, s.first_name`,
    ),
    overridesForRole(user.role),
  ]);
  const recovered = await recoveries();
  const hiddenHrefs = [...hiddenSet.hidden];
  const grantedHrefs = [...hiddenSet.granted];

  // A stand-in has no home centre — say where they are actually covering.
  let scopeLabel = "All centres";
  if (user.role === "backup_teacher") {
    const covering = await query<{ center_name: string; teacher: string }>(
      `SELECT c.name AS center_name, t.name AS teacher
         FROM teacher_coverage tc
         JOIN centers c ON c.id = tc.center_id
         JOIN users t ON t.id = tc.covering_id
        WHERE tc.backup_id = $1 AND tc.starts_on <= CURRENT_DATE
          AND (tc.ends_on IS NULL OR tc.ends_on >= CURRENT_DATE)`,
      [user.uid],
    );
    scopeLabel = covering.length === 0
      ? "No cover assigned"
      : covering.map((c) => `${c.center_name} · covering ${c.teacher}`).join("  ·  ");
  }

  const myCentres = user.extraCenterIds.length > 0
    ? await query<{ id: number; name: string }>(
        "SELECT id, name FROM centers WHERE id = ANY($1::bigint[]) ORDER BY code",
        [[user.homeCenterId, ...user.extraCenterIds]])
    : [];

  const locale = await getLocale();
  const t = await getT();

  return (
    <LocaleProvider locale={locale} dict={dictFor(locale)}>
    <RecoveredProvider value={recovered}>
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[236px] flex-none flex-col border-r border-[var(--border)] bg-white lg:flex">
        <Link href="/dashboard" className="block px-5 py-5">
          <Brand size="md" />
          <span className="mt-2 block text-[11px] text-[var(--muted)]">{t("Centre Management")}</span>
        </Link>

        <div className="flex-1 overflow-y-auto">
          <Sidebar role={user.role} hiddenHrefs={hiddenHrefs} grantedHrefs={grantedHrefs} />
        </div>

        <div className="border-t border-[var(--border)] p-3">
          <div className="flex items-center gap-2.5">
            <Avatar name={user.name} size={32} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium">{user.name}</div>
              <div className="truncate text-[11px] text-[var(--muted)]">
                {ROLE_LABEL[user.role]}{user.centerName ? ` · ${user.centerName}` : ""}
              </div>
            </div>
            <form action="/api/logout" method="post">
              <button className="rounded-md p-1.5 text-[var(--faint)] hover:bg-[#f1f1f8] hover:text-[var(--bad)]"
                title={t("Sign out")} type="submit">
                <IconLogout className="h-[17px] w-[17px]" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-[var(--border)] bg-white/85 px-4 py-3 backdrop-blur lg:px-8">
          <MobileNav
            role={user.role}
            name={user.name}
            centerName={user.centerName ?? null}
            scopeLabel={scopeLabel}
            hiddenHrefs={hiddenHrefs}
            grantedHrefs={grantedHrefs}
          />
          <Link href="/dashboard" className="lg:hidden">
            <Brand size="sm" />
          </Link>
          <div className="hidden text-[13px] text-[var(--muted)] lg:block">
            {user.centerName ?? scopeLabel}
          </div>
          <div className="ml-auto flex items-center gap-3">
            <LanguageToggle />
            <span className="hidden text-[13px] text-[var(--muted)] sm:inline">
              {fmtDate(new Date())}
            </span>
          </div>
        </header>

        {myCentres.length > 1 && (
          <form action={switchCentre}
            className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--brand-soft)] px-4 py-2 print:hidden lg:px-8">
            <span className="text-[13px] font-medium text-[var(--brand)]">{t("Working at")}</span>
            {myCentres.map((c) => (
              <button key={c.id} type="submit" name="center_id" value={c.id}
                aria-pressed={Number(c.id) === user.centerId}
                className={Number(c.id) === user.centerId ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}>
                {c.name}
              </button>
            ))}
          </form>
        )}

        {/* the foot of a phone screen belongs to the dock, so leave room for it */}
        <main className="mx-auto w-full max-w-[1180px] flex-1 px-5 py-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:px-8 lg:py-8 lg:pb-8">
          {/* Whoever is on a test login should never be in doubt that they are. */}
          {user.isTest && (
            <p className="mb-5 rounded-[9px] border border-[#f0d08a] bg-[#fdf6e3] px-3.5 py-2.5 text-[12.5px] text-[#7a5a12]">
              <b>Test login.</b> This account is hidden from the system — it is in no staff
              list, headcount, day book, dashboard or report, and neither is anything you do
              on it. Only you can see your own work here.
            </p>
          )}
          {children}
        </main>
      </div>

      {/* messages ride along on every page rather than living in a menu */}
      <Live after={since} />
      <ChatBubble unread={unread} />
      <ImageZoom />
      <NavProgress />
      <KeepOnError />
      <NewVersion build={buildId()} />
      <BirthdayToast kids={birthdayKids} />
    </div>
    </RecoveredProvider>
    </LocaleProvider>
  );
}
