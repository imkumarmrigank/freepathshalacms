"use server";
import { nextInQueue, ptmQueue, ptmRecordSession } from "@/lib/ptm-queue";
import { goTo } from "@/lib/go-to";
import { revalidatePath } from "next/cache";
import { today } from "@/lib/format";
import { requireUser, canTouchCenter } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { currentSession } from "@/lib/queries";
import { isGlobalRole, isTeaching } from "@/lib/roles";
import { FOLLOW_UP_OWNER_OPTIONS, NO_COMMITMENT, followUpDateFor } from "@/lib/ptm-meta";

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const num = (f: FormData, k: string) => {
  const v = f.get(k);
  return v === null || v === "" ? null : Number(v);
};

export async function recordInteraction(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };

  const studentId = Number(form.get("student_id"));
  if (!studentId) return { error: "Select a student." };

  const student = await one<{ center_id: number; class_level_id: number | null }>(
    `SELECT s.center_id, e.class_level_id
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.session_id = $2
      WHERE s.id = $1`,
    [studentId, session.id],
  );
  if (!student) return { error: "Student not found." };
  if (!canTouchCenter(user, student.center_id))
    return { error: "This student belongs to another centre." };

  // the form's required questions, checked here and not only in the browser
  const parentPresent = String(form.get("parent_present") ?? "");
  const engagement = String(form.get("engagement") ?? "");
  // Not every conversation leaves something owing. When the mentor says no
  // follow-up is needed, the owner and the date go with it. Otherwise the date
  // is not typed: it follows from who owns the follow-up.
  const followUpRequired = String(form.get("follow_up_required") ?? "yes") !== "no";
  const ownerRaw = String(form.get("follow_up_owner") ?? "");
  const owner = FOLLOW_UP_OWNER_OPTIONS.find((o) => o.value === ownerRaw);
  const priority = followUpRequired ? owner?.priority ?? "" : "";
  const followUpDate = followUpRequired && owner
    ? followUpDateFor(owner.value, new Date(`${today()}T00:00:00`)) : null;
  const confidence = form.get("confidence") ? Number(form.get("confidence")) : null;

  if (!parentPresent) return { error: "Say who attended." };
  if (!engagement) return { error: "Record the parent's engagement level." };
  if (followUpRequired && !owner) return { error: "Choose who the follow-up is with." };
  if (confidence === null || confidence < 1 || confidence > 5)
    return { error: "Rate your confidence in this family's progress from 1 to 5." };

  const concernTags = form.getAll("concern_tags").map(String).filter(Boolean);
  const commitmentTags = form.getAll("commitment_tags").map(String).filter(Boolean);
  if (concernTags.length === 0) return { error: "Choose at least one problem expressed by the parent." };
  if (commitmentTags.length === 0)
    return { error: "Record a commitment, or tick “No commitment taken”." };
  // "No commitment taken" stands alone
  if (commitmentTags.includes(NO_COMMITMENT) && commitmentTags.length > 1)
    return { error: "“No commitment taken” cannot be combined with other commitments." };

  // the date and the mentor are captured, not asked for
  const interactionDate = today();
  const mentorId = user.uid;
  const assigneeRaw = form.get("follow_up_assignee_id");
  const assigneeId = !followUpRequired
    ? null
    : assigneeRaw && String(assigneeRaw) !== "" ? Number(assigneeRaw) : mentorId;

  // attendance is already known, so it is taken from the record rather than typed
  const att = await one<{ present: string; marked: string }>(
    `SELECT count(*) FILTER (WHERE status IN ('present','late','half_day')) AS present,
            count(*) FILTER (WHERE status <> 'holiday') AS marked
       FROM student_attendance WHERE student_id = $1 AND session_id = $2`,
    [studentId, await ptmRecordSession(studentId, session.id)],
  );
  const marked = Number(att?.marked ?? 0);
  const attendancePct = marked > 0
    ? Math.round((Number(att!.present) / marked) * 1000) / 10 : null;

  const row = await one<{ id: number }>(
    `INSERT INTO ptm_interactions
       (meeting_id, student_id, session_id, class_level_id, center_id, mentor_id,
        interaction_date, mode, parent_present, engagement, attendance_pct,
        discussion, concerns, action_items, concern_tags, commitment_tags,
        follow_up_required, follow_up_date, follow_up_priority, follow_up_owner,
        follow_up_assignee_id, follow_up_status, confidence, support_needed,
        centre_feedback, follow_up_description)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
             $17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
     RETURNING id`,
    [num(form, "meeting_id"), studentId, session.id, student.class_level_id,
     student.center_id, mentorId,
     interactionDate, String(form.get("mode") ?? "in_person"),
     parentPresent, engagement, attendancePct,
     str(form, "discussion"), str(form, "concerns"), str(form, "action_items"),
     concernTags, commitmentTags,
     followUpRequired, followUpDate, priority || null,
     followUpRequired ? str(form, "follow_up_owner") : null,
     assigneeId, followUpRequired ? "pending" : "done",
     confidence, str(form, "support_needed"), str(form, "centre_feedback"),
     followUpRequired ? str(form, "follow_up_description") : null],
  );

  revalidatePath("/ptm");
  revalidatePath("/follow-ups");
  // a PTM day is one family after another: straight on to the next child of this
  // PTM, and when none is left, ask which centre comes next
  const meetingId = num(form, "meeting_id");
  const queue = meetingId ? await ptmQueue(meetingId, session.id) : null;
  if (queue && queue.center_id === student.center_id) {
    const next = nextInQueue(queue.students, studentId);
    return goTo(next
      ? `/ptm/new?meeting=${queue.id}&student=${next.id}&saved=${row!.id}`
      : `/ptm/next?meeting=${queue.id}&saved=${row!.id}`);
  }
  return goTo(`/ptm/${row!.id}?created=1`);
}

/**
 * Close a follow-up, cancel it, or put it back on the list. Anyone who can
 * touch the centre may do it, at any time — a promise kept early is closed
 * early, and a follow-up closed by mistake should not need a new PTM record.
 */
export async function closeFollowUp(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const status = String(form.get("follow_up_status") ?? "done");
  if (!["done", "cancelled", "pending"].includes(status))
    return { error: "Say whether it is done, cancelled or still open." };

  const row = await one<{ center_id: number }>(
    "SELECT center_id FROM ptm_interactions WHERE id = $1", [id],
  );
  if (!row) return { error: "Interaction not found." };
  if (!canTouchCenter(user, row.center_id))
    return { error: "This record belongs to another centre." };

  await query(
    `UPDATE ptm_interactions
        SET follow_up_status = $2,
            -- a note is added when one is given; reopening keeps what was written
            follow_up_notes = COALESCE($3, follow_up_notes)
      WHERE id = $1`,
    [id, status, str(form, "follow_up_notes")],
  );
  revalidatePath("/follow-ups");
  revalidatePath("/dashboard");
  revalidatePath(`/ptm/${id}`);
  return {
    ok: status === "done" ? "Follow-up closed."
      : status === "cancelled" ? "Follow-up cancelled."
      : "Follow-up reopened.",
  };
}

/** Hand an open follow-up to a teacher, or take it back. */
export async function assignFollowUp(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const raw = String(form.get("follow_up_assignee_id") ?? "");
  const assignee = raw === "" ? null : Number(raw);

  const row = await one<{ center_id: number }>(
    "SELECT center_id FROM ptm_interactions WHERE id = $1", [id]);
  if (!row) return { error: "Interaction not found." };
  if (!canTouchCenter(user, row.center_id))
    return { error: "This record belongs to another centre." };

  if (assignee !== null) {
    const target = await one<{ role: string; center_id: number | null }>(
      "SELECT role, center_id FROM users WHERE id = $1 AND is_active", [assignee]);
    if (!target) return { error: "That person could not be found." };
    if (!["teacher", "backup_teacher", "center_manager"].includes(target.role))
      return { error: "Follow-ups are assigned to teachers and centre managers." };
    if (target.center_id !== row.center_id && target.role !== "backup_teacher"
      && !(await one("SELECT 1 AS ok FROM user_centers WHERE user_id = $1 AND center_id = $2",
        [assignee, row.center_id])))
      return { error: "That teacher is at another centre." };
  }

  await query("UPDATE ptm_interactions SET follow_up_assignee_id = $2 WHERE id = $1",
    [id, assignee]);
  revalidatePath("/follow-ups");
  revalidatePath(`/ptm/${id}`);
  return { ok: assignee === null ? "Follow-up left with you." : "Follow-up assigned." };
}

export async function rescheduleMeeting(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (isTeaching(user.role)) return { error: "Only managers can reschedule PTM days." };

  const id = Number(form.get("meeting_id"));
  if (!id) return { error: "Which meeting?" };

  const meeting = await one<{ center_id: number; status: string; meeting_date: string }>(
    "SELECT center_id, status, meeting_date FROM ptm_meetings WHERE id = $1", [id]);
  if (!meeting) return { error: "Meeting not found." };
  if (!canTouchCenter(user, meeting.center_id))
    return { error: "That meeting belongs to another centre." };
  if (meeting.status === "completed")
    return { error: "A completed PTM cannot be rescheduled." };
  if (meeting.status === "cancelled")
    return { error: "A cancelled PTM cannot be rescheduled." };

  const newDate = str(form, "meeting_date");
  if (!newDate) return { error: "Pick the new date." };

  await query(
    `UPDATE ptm_meetings
        SET meeting_date = $2, start_time = $3, end_time = $4
      WHERE id = $1`,
    [id, newDate, str(form, "start_time"), str(form, "end_time")],
  );
  revalidatePath("/ptm/meetings");
  return { ok: "Meeting rescheduled." };
}

export async function scheduleMeeting(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (isTeaching(user.role)) return { error: "Only managers can schedule PTM days." };
  const session = await currentSession();
  if (!session) return { error: "No academic session is open." };

  const centerId = isGlobalRole(user.role) ? Number(form.get("center_id")) : user.centerId;
  if (!centerId) return { error: "Select a centre." };
  if (!canTouchCenter(user, centerId)) return { error: "That centre is not one of yours." };

  await query(
    `INSERT INTO ptm_meetings
       (title, center_id, session_id, class_level_id, meeting_date, start_time, end_time,
        mode, agenda, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [String(form.get("title") ?? "Parent-Teacher Meeting"), centerId, session.id,
     num(form, "class_level_id"), str(form, "meeting_date"),
     str(form, "start_time"), str(form, "end_time"),
     String(form.get("mode") ?? "in_person"), str(form, "agenda"), user.uid],
  );
  revalidatePath("/ptm");
  return { ok: "PTM scheduled." };
}
