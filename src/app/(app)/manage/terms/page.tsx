import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { Alert, Card, PageHeader } from "@/components/ui";
import { currentSession } from "@/lib/queries";
import { suggestTerms } from "@/lib/term-dates";
import { savedTerms, workingDays } from "@/lib/term-dates-db";
import TermsForm from "./TermsForm";

export const metadata = { title: "Term dates · Pehchaan" };

export default async function TermDatesPage() {
  await requireRole("super_admin", "admin");
  const session = await currentSession();
  if (!session) return <Alert kind="warn">No academic session is open.</Alert>;
  const [days, saved] = await Promise.all([workingDays(session), savedTerms(session.id)]);
  if (days.length === 0) return <Alert kind="warn">This session has no working days.</Alert>;
  const sessionEnd = String(session.end_date).slice(0, 10);

  return (
    <>
      <PageHeader title="Term dates" subtitle={`${session.name} — the same for every centre`} />
      <Card className="mt-4">
        <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
          Terms 1 and 2 are usually 105 working days and Term 3 takes what is left. The last 15
          working days of each are for exams and entering marks. A term starts on the working day
          after the one before ends. Weekly days off and{" "}
          <Link href="/manage/holidays" className="underline">holidays for all centres</Link> are
          not counted, so add the year&rsquo;s holidays first. The syllabus and teaching plans
          follow these dates.
        </p>
      </Card>
      <Card className="mt-4">
        <TermsForm days={days} saved={saved.length === 3} sessionEnd={sessionEnd}
          initial={saved.length === 3 ? saved : suggestTerms(days, sessionEnd)} />
      </Card>
    </>
  );
}
