"use client";
import Link from "next/link";

/**
 * What a person sees when a page or a save fails unexpectedly, in place of the
 * blank "Application error" screen. The menu stays, so they are not stranded.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card card-pad mx-auto mt-6 max-w-[560px]" role="alert">
      <h1 className="mb-2 text-[17px] font-semibold">Something went wrong</h1>
      <p className="mb-2 text-[14px] text-[var(--muted)]">
        This page could not finish. It may be a weak internet connection, or the system was
        updated while the page was open.
      </p>
      <p className="mb-4 text-[14px]">
        <strong>If you were saving something,</strong> check whether it was saved before you enter it again.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Reload the page
        </button>
        <button type="button" className="btn btn-ghost" onClick={reset}>Try again</button>
        <Link href="/dashboard" className="btn btn-ghost">Go to the dashboard</Link>
      </div>
      {error.digest && (
        <p className="mt-4 text-[12px] text-[var(--faint)]">Reference for your administrator: {error.digest}</p>
      )}
    </div>
  );
}
