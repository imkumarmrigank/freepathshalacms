/**
 * Runs once when the server starts.
 *
 * For some server actions Next sends a request to itself, at
 * http://localhost:<port>. On Hostinger the app has no port: LiteSpeed talks to
 * it over a unix socket, so that request always fails ("fetch failed"). When it
 * is a forwarded action the browser is sent an empty reply, which it cannot
 * read, and the page crashes. Point the app at its public address instead.
 * LSNODE_SOCKET is only set there, so local runs are left alone.
 */
export function register() {
  // The people using this are in India and the host's clock is UTC. Without this
  // a check-in at 9:00 shows as 3:30, and until half past five each morning
  // "today" is still yesterday.
  process.env.TZ = "Asia/Kolkata";

  if (process.env.LSNODE_SOCKET) {
    process.env.__NEXT_PRIVATE_ORIGIN =
      process.env.APP_ORIGIN || "https://sms.freepathshala.in";
  }
}
