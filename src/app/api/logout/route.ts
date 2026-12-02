import { destroySession } from "@/lib/auth";

/**
 * Signing out is a plain form post answered with a plain redirect, so the
 * browser itself does the moving. As a server action it waited on the app's own
 * page updating, and a page that had stopped updating could not be signed out
 * of without a reload.
 */
export async function POST() {
  await destroySession();
  // relative on purpose: behind the host's proxy the request URL is not the public one
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
