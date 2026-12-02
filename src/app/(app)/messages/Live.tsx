"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ChatMessage } from "@/lib/chat";

const EVERY_MS = 8_000;

/**
 * Asks for new messages every few seconds and re-broadcasts what arrives as a
 * window event, so the thread and the conversation list both hear it.
 *
 * It used to hold a server-sent stream open from every tab for as long as the
 * tab lived. This host gives an app a limited number of connections, and each
 * one held is one a page, a save or a sign-out cannot use. A short request that
 * finishes, and none at all from a tab nobody is looking at, costs far less.
 */
export default function Live({ after }: { after: number }) {
  const router = useRouter();

  useEffect(() => {
    let cursor = after;
    let stopped = false;
    let busy = false;

    const ask = async () => {
      if (stopped || busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch(`/api/chat/poll?after=${cursor}`,
          { cache: "no-store", signal: AbortSignal.timeout(15_000) });
        if (!res.ok) return;
        const rows: ChatMessage[] = await res.json();
        if (stopped || rows.length === 0) return;
        cursor = Math.max(cursor, ...rows.map((r) => Number(r.id)));
        window.dispatchEvent(new CustomEvent("fp:messages", { detail: rows }));
        // the list of conversations, its ordering and the unread badges are
        // rendered on the server, so ask for them again
        router.refresh();
      } catch {
        // offline or slow: the next turn asks again from the same place
      } finally {
        busy = false;
      }
    };

    const timer = setInterval(ask, EVERY_MS);
    document.addEventListener("visibilitychange", ask);
    void ask();
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [after, router]);

  return null;
}
