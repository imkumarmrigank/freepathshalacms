"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** After this long without arriving, load the page the ordinary way instead. */
const GIVE_UP_MS = 10_000;

/**
 * Shows at once that a click was heard, and never leaves a click unanswered.
 *
 * A bar runs along the top from the moment a link is clicked until the new page
 * is on screen. If the app has not got there after ten seconds, the browser is
 * sent to the address itself, which does not depend on the page already open.
 *
 * This is deliberately not a loading.tsx: that placeholder was removed because
 * with it a save could be left stuck on "Saving…".
 */
function Watch() {
  const path = usePathname();
  const query = useSearchParams().toString();
  const [going, setGoing] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // arrived
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    setGoing(null);
  }, [path, query]);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname.startsWith("/api/")) return;
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      if (timer.current) clearTimeout(timer.current);
      setGoing(to.href);
      timer.current = setTimeout(() => window.location.assign(to.href), GIVE_UP_MS);
    };
    // capture, so it is heard even where the link's own handler stops the event
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("click", click, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!going) return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[120] print:hidden">
      <style>{`@keyframes fp-nav{0%{transform:translateX(-100%)}100%{transform:translateX(350%)}}`}</style>
      <div className="h-[3px] w-full overflow-hidden bg-[var(--brand-soft)]">
        <div className="h-full w-[30%] bg-[var(--brand)]" style={{ animation: "fp-nav 1.1s linear infinite" }} />
      </div>
      <div className="mx-auto mt-2 w-fit rounded-full bg-[#16162a]/90 px-3 py-1 text-[12px] font-semibold text-white shadow">
        Opening…
      </div>
    </div>
  );
}

export default function NavProgress() {
  return <Suspense fallback={null}><Watch /></Suspense>;
}
