import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { Alert, Card, PageHeader } from "@/components/ui";
import { listClasses } from "@/lib/queries";
import { defaultSettings } from "@/lib/subject-settings";
import { settingsFor } from "@/lib/subject-settings-db";
import MarksForm from "./MarksForm";

export const metadata = { title: "Subjects and marks · Pehchaan" };

export default async function SubjectMarksPage({
  searchParams,
}: { searchParams: Promise<{ class?: string; kind?: string }> }) {
  await requireRole("super_admin", "admin");
  const sp = await searchParams;
  const kind = sp.kind === "promotional" ? "promotional" : "monthly";
  // only the classes that have a standard test
  const classes = (await listClasses()).filter((c) => defaultSettings(c.name, kind).length > 0);
  const cls = classes.find((c) => c.id === Number(sp.class)) ?? classes[0];
  if (!cls) return <Alert kind="warn">No class has a standard test.</Alert>;

  const settings = await settingsFor(cls.id, cls.name, kind);
  const pill = (on: boolean) => `rounded-full px-3 py-1.5 text-[12.5px] ${
    on ? "bg-[var(--brand)] text-white" : "bg-[#f4f4f9] text-[var(--muted)] hover:bg-[#ececf3]"}`;

  return (
    <>
      <PageHeader title="Subjects and marks"
        subtitle={`${cls.name} — the same for every centre`} />
      <Card className="mt-4">
        <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
          New tests are made from these settings. Saving also updates this session&rsquo;s tests
          of the same class and kind that have no marks entered. A test with marks or already
          published is never changed. An optional subject is shown on the report card but is
          left out of totals and pass results.
        </p>
      </Card>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {classes.map((c) => (
          <Link key={c.id} href={`/manage/subject-marks?class=${c.id}&kind=${kind}`} className={pill(c.id === cls.id)}>
            {c.name}
          </Link>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(["monthly", "promotional"] as const).map((k) => (
          <Link key={k} href={`/manage/subject-marks?class=${cls.id}&kind=${k}`} className={pill(k === kind)}>
            {k === "monthly" ? "Monthly test" : "Promotional test (April, August, December)"}
          </Link>
        ))}
      </div>
      <Card className="mt-4">
        <MarksForm key={`${cls.id}-${kind}`} classId={cls.id} kind={kind} settings={settings} />
      </Card>
    </>
  );
}
