import { cache } from "react";
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { one, query } from "./db";

export const COOKIE = "fp_session";
/** Which of their centres a multi-centre person is working at just now. */
export const CENTRE_COOKIE = "fp_centre";
export type { Role } from "./roles";
import { can, canWorkAtSeveralCentres, isGlobalRole, type Feature, type Role } from "./roles";

export type SessionUser = {
  uid: number;
  name: string;
  email: string;
  role: Role;
  centerId: number | null;
  centerName: string | null;
  /** The centre on their staff record. centerId is the one they are working at now. */
  homeCenterId: number | null;
  /** Further centres a teacher or manager has been allotted by the office. Empty otherwise. */
  extraCenterIds: number[];
  /** Centres a backup teacher is currently standing in at. Empty otherwise. */
  centerIds: number[];
  /** Teachers this person is currently covering, whose classes they inherit. */
  coveringIds: number[];
  /**
   * A test login — the office seeing the system as this role. Kept out of
   * every staff list, count and report, and so is the work it does. The
   * person signed in still sees their own work; nobody else does.
   */
  isTest: boolean;
};

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(s);
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/**
 * Where this person is posted now. The sign-in cookie lasts a week and
 * remembers the centre they had that day, so someone moved on Monday went on
 * being checked in, and listed, at the old one.
 */
const posting = cache(async (uid: number) => {
  try {
    return await one<{ center_id: number | null; center_name: string | null }>(
      `SELECT u.center_id, c.name AS center_name
         FROM users u LEFT JOIN centers c ON c.id = u.center_id
        WHERE u.id = $1`, [uid]);
  } catch {
    return null;              // the database is unreachable: go by the cookie
  }
});

/** Centres allotted to a teacher or centre manager on top of their own. Read live, so no re-login. */
const extras = cache(async (uid: number) => {
  try {
    return await query<{ id: number; name: string }>(
      `SELECT c.id, c.name FROM user_centers uc JOIN centers c ON c.id = uc.center_id
        WHERE uc.user_id = $1 AND c.is_active ORDER BY c.code`, [uid]);
  } catch {
    return [];
  }
});

export async function getSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const now = await posting(Number(payload.uid));
    const home = now ? (now.center_id == null ? null : Number(now.center_id))
      : payload.centerId == null ? null : Number(payload.centerId);
    let centerId = home;
    let centerName = now ? now.center_name
      : payload.centerName == null ? null : String(payload.centerName);
    const more = canWorkAtSeveralCentres(payload.role as Role) && home != null
      ? (await extras(Number(payload.uid))).filter((c) => Number(c.id) !== home) : [];
    // the switcher only chooses among centres already allotted to them
    const chosen = Number((await cookies()).get(CENTRE_COOKIE)?.value);
    const at = more.find((c) => Number(c.id) === chosen);
    if (at) { centerId = Number(at.id); centerName = at.name; }
    return {
      uid: Number(payload.uid),
      name: String(payload.name),
      email: String(payload.email),
      role: payload.role as Role,
      centerId,
      centerName,
      homeCenterId: home,
      extraCenterIds: more.map((c) => Number(c.id)),
      centerIds: Array.isArray(payload.centerIds) ? payload.centerIds.map(Number) : [],
      coveringIds: Array.isArray(payload.coveringIds) ? payload.coveringIds.map(Number) : [],
      isTest: payload.isTest === true,
    };
  } catch {
    return null;
  }
}

/** Use in every protected page / action. */
export async function requireUser(): Promise<SessionUser> {
  const u = await getSession();
  if (!u) redirect("/login");
  return u;
}

/** Redirects unless this role holds the feature. The sidebar hides it; this refuses it. */
export async function requireFeature(feature: Feature): Promise<SessionUser> {
  const u = await requireUser();
  if (!can(u.role, feature)) redirect("/dashboard?denied=1");
  return u;
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const u = await requireUser();
  if (!roles.includes(u.role)) redirect("/dashboard?denied=1");
  return u;
}

export const isAdmin = (u: SessionUser) => u.role === "super_admin";
/** Works across every centre rather than being pinned to one. */
export const isGlobal = (u: SessionUser) => isGlobalRole(u.role);
export const canManageCenter = (u: SessionUser) =>
  isGlobalRole(u.role) || u.role === "center_manager";

/** Every centre this user may act on, or null when unrestricted. */
export function allowedCenterIds(u: SessionUser): number[] | null {
  if (isGlobalRole(u.role)) return null;              // super admin, admin, mentor
  if (u.role === "backup_teacher") return u.centerIds; // wherever they are covering
  if (u.homeCenterId != null && u.extraCenterIds.length > 0)
    return [u.homeCenterId, ...u.extraCenterIds];
  return u.centerId == null ? [] : [u.centerId];
}

/**
 * Whose class allocations this person acts under. A backup teacher inherits the
 * classes of every teacher they are currently standing in for.
 */
export function effectiveTeacherIds(u: SessionUser): number[] {
  return u.role === "backup_teacher" ? [u.uid, ...u.coveringIds] : [u.uid];
}

/** May this user read or change something belonging to that centre? */
export function canTouchCenter(u: SessionUser, centerId: number | null | undefined) {
  if (centerId == null) return false;
  const allowed = allowedCenterIds(u);
  return allowed === null || allowed.includes(centerId);
}

/**
 * Centre scoping: super admins see everything (or a chosen centre); a mentor
 * works within the centres allotted to them; managers and teachers are pinned
 * to their own.
 */
export function scopedCenterId(u: SessionUser, requested?: number | null): number | null {
  if (isGlobalRole(u.role)) return requested ?? null;
  if (u.role === "backup_teacher") {
    if (requested != null && u.centerIds.includes(requested)) return requested;
    // never fall through to "no filter" — that would expose every centre
    return u.centerIds[0] ?? -1;
  }
  return u.centerId;
}

export async function verifyLogin(email: string, password: string) {
  const row = await one<{
    id: number; name: string; email: string; password_hash: string;
    role: Role; center_id: number | null; center_name: string | null; is_active: boolean;
    is_test: boolean;
  }>(
    `SELECT u.id, u.name, u.email, u.password_hash, u.role, u.center_id, u.is_active,
            u.is_test, c.name AS center_name
       FROM users u LEFT JOIN centers c ON c.id = u.center_id
      WHERE lower(u.email) = lower($1)`,
    [email.trim()],
  );
  if (!row || !row.is_active) return null;
  if (!(await bcrypt.compare(password, row.password_hash))) return null;
  await query("UPDATE users SET last_login_at = now() WHERE id = $1", [row.id]);
  // A backup teacher's reach comes from the stand-ins they are currently on.
  const coverage = row.role === "backup_teacher"
    ? await query<{ center_id: number; covering_id: number }>(
        `SELECT center_id, covering_id FROM teacher_coverage
          WHERE backup_id = $1 AND starts_on <= CURRENT_DATE
            AND (ends_on IS NULL OR ends_on >= CURRENT_DATE)`,
        [row.id])
    : [];

  return {
    uid: row.id, name: row.name, email: row.email, role: row.role,
    centerId: row.center_id, centerName: row.center_name,
    homeCenterId: row.center_id, extraCenterIds: [],
    centerIds: [...new Set(coverage.map((c) => c.center_id))],
    coveringIds: [...new Set(coverage.map((c) => c.covering_id))],
    isTest: row.is_test,
  } satisfies SessionUser;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
