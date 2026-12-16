import { requireRole, allowedCenterIds } from "@/lib/auth";
import { Badge, Card, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { listRequests } from "@/lib/promotion-requests";
import RequestList from "./RequestList";

export const metadata = { title: "Promotion requests · Pehchaan" };

export default async function PromotionRequestsPage() {
  const user = await requireRole("center_manager", "admin", "super_admin");
  const centers = allowedCenterIds(user);
  const [waiting, done] = await Promise.all([listRequests(centers, true), listRequests(centers, false)]);
  return (
    <>
      <PageHeader title="Promotion requests"
        subtitle="Children whose teacher has asked for them to move up a class now" />
      <RequestList rows={waiting} />
      {done.length > 0 && (
        <Card pad={false} className="mt-5">
          <h2 className="px-5 pb-3 pt-4 text-[15px] font-semibold">Recently decided</h2>
          <div className="overflow-x-auto">
            <table className="tbl w-full text-[13px]">
              <thead><tr><th>Student</th><th>Centre</th><th>Move</th><th>Asked by</th><th>Decision</th><th>Note</th></tr></thead>
              <tbody>
                {done.map((r) => (
                  <tr key={r.id}>
                    <td>{r.student}<div className="text-[12px] text-[var(--muted)]">{r.enrollment_no}</div></td>
                    <td>{r.center}</td>
                    <td className="whitespace-nowrap">{r.from_class} → {r.to_class}</td>
                    <td>{r.requested_by ?? "—"}<div className="text-[12px] text-[var(--muted)]">{fmtDate(r.requested_at)}</div></td>
                    <td><Badge tone={r.status === "approved" ? "ok" : "bad"}>{r.status === "approved" ? "Approved" : "Declined"}</Badge>
                      <div className="mt-0.5 text-[12px] text-[var(--muted)]">{r.decided_by ?? ""}</div></td>
                    <td className="max-w-[300px] text-[var(--muted)]">{r.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
