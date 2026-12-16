"use server";
import { requireUser } from "@/lib/auth";
import { isGlobalRole } from "@/lib/roles";
import { staffNoteOn } from "@/lib/day-book";
import { computerDayDetail } from "@/lib/day-book-computer";

/** One computer teacher's day, item by item, for the panel that opens on a row. */
export async function loadComputerDay(day: string, personId: number, centerId: number | null) {
  const user = await requireUser();
  if (!isGlobalRole(user.role) || user.role === "computer_teacher")
    return { error: "Not your day book." };
  const [items, note] = await Promise.all([
    computerDayDetail(day, personId, centerId),
    staffNoteOn(day, personId),
  ]);
  return { items, note };
}
