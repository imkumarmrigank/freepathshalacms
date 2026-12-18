"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { canWorkAtSeveralCentres } from "@/lib/roles";
import { CENTRE_COOKIE, allowedCenterIds, requireUser } from "@/lib/auth";

/** A multi-centre teacher or manager choosing where they are working now. */
export async function switchCentre(form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("center_id"));
  if (!canWorkAtSeveralCentres(user.role) || !(allowedCenterIds(user) ?? []).includes(id)) return;
  (await cookies()).set(CENTRE_COOKIE, String(id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  revalidatePath("/", "layout");
}
