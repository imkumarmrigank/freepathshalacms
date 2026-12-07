import { NextResponse } from "next/server";
import { ensureMonthExams } from "@/lib/auto-exams";

/** For a scheduled job: sets up this month's tests even if nobody has opened the app yet. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`)
    return new NextResponse("Unauthorized", { status: 401 });
  return NextResponse.json({ ok: true, created: await ensureMonthExams() });
}
