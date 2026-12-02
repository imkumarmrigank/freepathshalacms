"use client";
import { useEffect, useState } from "react";
import { useT } from "./LocaleProvider";

const EVERY_MS = 60_000;
const SNOOZE_MS = 10 * 60_000;

/**
 * Tells somebody on an old copy of the system that a newer one is live.
 *
 * It only asks. Nobody is signed out and nothing reloads by itself, because the
 * person may be half way through a register or an admission.
 */
export default function NewVersion({ build }: { build: string }) {
  const t = useT();
  // the build this page was first loaded from: a later refresh must not move it
  const [mine] = useState(build);
  const [stale, setStale] = useState(false);
  const [snoozed, setSnoozed] = useState(false);

  useEffect(() => {
    if (!mine) return;
    let stopped = false;
    const check = async () => {
      if (stopped || document.hidden) return;
      try {
        const res = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
        if (!res.ok) return;
        const { build: live } = await res.json();
        if (!stopped && live && live !== mine) setStale(true);
      } catch {
        // offline, or the server is restarting: ask again next time
      }
    };
    const timer = setInterval(check, EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [mine]);

  useEffect(() => {
    if (!snoozed) return;
    const back = setTimeout(() => setSnoozed(false), SNOOZE_MS);
    return () => clearTimeout(back);
  }, [snoozed]);

  if (!stale || snoozed) return null;
  return (
    <div role="alertdialog" aria-labelledby="new-version-title" aria-describedby="new-version-text"
      className="fixed inset-x-3 top-3 z-[110] mx-auto max-w-[440px] rounded-[12px] border border-[var(--border)]
        bg-white p-4 shadow-2xl print:hidden">
      <p id="new-version-title" className="text-[15px] font-semibold">{t("A new version is available")}</p>
      <p id="new-version-text" className="mt-1 text-[13px] text-[var(--muted)]">
        {t("Please save any work you have open, then reload. You will stay signed in.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
          {t("Reload now")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSnoozed(true)}>
          {t("Remind me in 10 minutes")}
        </button>
      </div>
    </div>
  );
}
