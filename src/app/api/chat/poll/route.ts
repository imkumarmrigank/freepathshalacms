import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { messagesSince } from "@/lib/chat";

export const dynamic = "force-dynamic";

/** New messages since the cursor, answered at once. */
export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
  return NextResponse.json(await messagesSince(user.uid, after), {
    headers: { "Cache-Control": "no-store" },
  });
}
