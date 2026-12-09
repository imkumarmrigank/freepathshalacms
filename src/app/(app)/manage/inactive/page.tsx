import OffRollPage from "../suspended/OffRollPage";

export const metadata = { title: "Inactive students · Pehchaan" };

export default function InactivePage({
  searchParams,
}: { searchParams: Promise<{ center?: string; q?: string }> }) {
  return <OffRollPage status="inactive" searchParams={searchParams} />;
}
