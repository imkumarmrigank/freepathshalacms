import { NextResponse } from "next/server";
import { ensureInactiveCheck } from "@/lib/auto-inactive";

/** Daily: children absent for more than 30 days, or who did not return after a planned absence, go off the roll. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`)
    return new NextResponse("Unauthorized", { status: 401 });
  return NextResponse.json({ ok: true, madeInactive: await ensureInactiveCheck() });
}
