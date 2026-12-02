import { getSession } from "@/lib/auth";
import { messagesSince } from "@/lib/chat";

export const dynamic = "force-dynamic";

/**
 * Only for tabs left open from before messages moved to /api/chat/poll. It
 * hands over what is new and closes at once, so an old tab no longer holds a
 * connection open. Safe to delete once every tab has been reloaded.
 */
export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
  const rows = await messagesSince(user.uid, after);
  const body = "retry: 15000\n\n"
    + (rows.length ? `event: messages\ndata: ${JSON.stringify(rows)}\n\n` : "");
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
  });
}
