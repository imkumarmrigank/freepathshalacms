"use server";
import { revalidatePath } from "next/cache";
import { today } from "@/lib/format";
import { redirect } from "next/navigation";
import { PLANNED_ABSENCE_REASONS } from "@/lib/attendance-meta";
import { requireUser, canTouchCenter, effectiveTeacherIds } from "@/lib/auth";
import { tx, query, one } from "@/lib/db";
import { nextEnrollmentNo } from "@/lib/enrollment";
import { currentSession } from "@/lib/queries";
import { isGlobalRole, isTeaching, canMarkDropout, canChangeSection } from "@/lib/roles";
import { isDropoutReason } from "@/lib/dropout-meta";
import { isSection } from "@/lib/sections";
import { RECOMMENDERS, PTM_RECOMMENDER } from "@/lib/promotion-meta";
import { humanError } from "@/lib/human-error";
import { fileRequests } from "@/lib/promotion-requests";

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/**
 * A child coming back after the session changed has no enrolment in the new
 * one, and the register lists enrolments: without this they are active and on
 * no register at all. They return to the class they were last in, which can
 * then be changed from their page.
 */
async function ensureEnrolledThisSession(
  run: (sql: string, params: unknown[]) => Promise<unknown>, studentId: number,
) {
  const session = await currentSession();
  if (!session) return;
  await run(
    `INSERT INTO enrollments (student_id, session_id, class_level_id, center_id, enrolled_on, source, status)
     SELECT s.id, $2, e.class_level_id, s.center_id, $3::date, 'mid_session', 'active'
       FROM students s
       JOIN enrollments e ON e.student_id = s.id
      WHERE s.id = $1
        AND NOT EXISTS (SELECT 1 FROM enrollments x WHERE x.student_id = $1 AND x.session_id = $2)
      ORDER BY e.id DESC LIMIT 1`,
    [studentId, session.id, today()]);
}

/**
 * Writes a child's return into the reactivation log, so the "Recovered" mark
 * can say what they had been. The suspended list writes its own row, with the
 * centre and class they come back to; here both stay as they are.
 */
async function logReturn(
  run: (sql: string, params: unknown[]) => Promise<unknown>,
  studentId: number, fromStatus: string, userId: number, leftReason: string | null,
) {
  await run(
    `INSERT INTO student_reactivations
       (student_id, session_id, from_status, from_center_id, to_center_id,
        from_class_id, to_class_id, reactivated_on, left_reason, reactivated_by)
     SELECT s.id, e.session_id, $2, s.center_id, s.center_id,
            e.class_level_id, e.class_level_id, $3::date, $4, $5
       FROM students s
       JOIN enrollments e ON e.student_id = s.id
      WHERE s.id = $1
      ORDER BY e.id DESC LIMIT 1`,
    [studentId, fromStatus, today(), leftReason, userId]);
}

export async function createStudent(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (isTeaching(user.role))
    return { error: "Only the centre manager can admit a student." };
  const session = await currentSession();
  if (!session) return { error: "No current academic session. Ask an admin to open one." };

  const centerId = isGlobalRole(user.role)
    ? Number(form.get("center_id")) : user.centerId;
  if (!centerId) return { error: "Select a centre." };
  if (!canTouchCenter(user, centerId)) return { error: "That centre is not one of yours." };

  const classLevelId = Number(form.get("class_level_id"));
  if (!classLevelId) return { error: "Select a class." };

  const first = str(form, "first_name");
  if (!first) return { error: "First name is required." };

  // A student joining after the session started is a mid-session admission.
  const enrolledOn = str(form, "enrolled_on") ?? today();
  const source = enrolledOn > session.start_date.slice(0, 10) ? "mid_session" : "new";

  let studentId: number;
  let enrollmentNo: string;
  try {
    ({ studentId, enrollmentNo } = await tx(async (c) => {
      const no = await nextEnrollmentNo(c, centerId);
      const { rows: [s] } = await c.query<{ id: number }>(
        `INSERT INTO students (enrollment_no, center_id, first_name, last_name, gender, dob,
            father_name, mother_name, guardian_name, primary_phone, alt_phone, email,
            address, admission_date, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
        [no, centerId, first, str(form, "last_name"), str(form, "gender"), str(form, "dob"),
         str(form, "father_name"), str(form, "mother_name"), str(form, "guardian_name"),
         str(form, "primary_phone"), str(form, "alt_phone"), str(form, "email"),
         str(form, "address"), enrolledOn, str(form, "notes"), user.uid],
      );
      await c.query(
        `INSERT INTO enrollments (student_id, session_id, class_level_id, center_id,
            section, roll_no, enrolled_on, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        // blank → the centre's own section (E at an evening-only centre)
        [s.id, session.id, classLevelId, centerId, isSection(form.get("section")) ? form.get("section") : null,
         form.get("roll_no") ? Number(form.get("roll_no")) : null, enrolledOn, source],
      );
      return { studentId: s.id, enrollmentNo: no };
    }));
  } catch (err) {
    return { error: humanError(err, "Could not save the student.") };
  }

  revalidatePath("/students");
  redirect(`/students/${studentId}?created=${encodeURIComponent(enrollmentNo)}`);
}

export async function updateStudent(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const existing = await one<{ center_id: number; status: string }>(
    "SELECT center_id, status FROM students WHERE id = $1", [id],
  );
  if (!existing) return { error: "Student not found." };
  if (!canTouchCenter(user, existing.center_id))
    return { error: "This student belongs to another centre." };

  if (!str(form, "first_name")) return { error: "The student's first name cannot be blank." };

  // dropping a child off the roll is an administrator's call, made on its own
  // control with a reason attached — never a quiet change of this dropdown
  const status = String(form.get("status") ?? "active");
  if (status === "dropped" && existing.status !== "dropped" && !canMarkDropout(user.role))
    return { error: "Only an administrator can mark a student as dropped out." };
  if (existing.status === "dropped" && status !== "dropped" && !canMarkDropout(user.role))
    return { error: "Only an administrator can bring a dropped-out student back." };
  // Suspending is the office's call; bringing a suspended child back goes through
  // Students → Suspended, which also sets the centre and class they return to.
  if (status === "suspended" && existing.status !== "suspended" && !canMarkDropout(user.role))
    return { error: "Only an administrator can suspend a student." };
  if (existing.status === "suspended" && status !== "suspended")
    return { error: "Bring a suspended student back from Students → Suspended students, "
      + "so their centre and class are set at the same time." };

  // Everything the admission record shows, except the admission number and the
  // Admission & scheme block — those have their own controls and their own audit.
  const digits = (k: string) => {
    const v = str(form, k);
    return v === null ? null : v.replace(/\D/g, "") || null;
  };
  for (const k of ["aadhaar_number", "father_aadhaar_number",
                   "mother_aadhaar_number", "guardian_aadhaar_number"]) {
    const v = digits(k);
    if (v && v.length !== 12)
      return { error: "An Aadhaar number must be 12 digits." };
  }
  const media = (k: string) => {
    const v = str(form, k);
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const tri = (k: string) => {
    const v = str(form, k);
    return v === "yes" ? true : v === "no" ? false : null;
  };
  const money = (k: string) => {
    const v = digits(k);
    return v === null ? null : Number(v);
  };

  const cols = [
    "first_name", "last_name", "gender", "dob", "registration_no", "place_of_birth",
    "blood_group", "nationality", "religion", "caste", "category", "medium", "apaar_id",
    "disability_details",
    "primary_phone", "whatsapp_number", "alt_phone", "email",
    "house_block", "pincode", "city", "state", "country", "address",
    "father_name", "father_qualification", "father_occupation", "father_occupation_other",
    "father_email", "father_mobile", "father_residential_address", "father_official_address",
    "mother_name", "mother_qualification", "mother_occupation", "mother_occupation_other",
    "mother_email", "mother_mobile", "mother_residential_address", "mother_official_address",
    "guardian_name", "guardian_qualification", "guardian_occupation", "guardian_occupation_other",
    "guardian_email", "guardian_mobile", "guardian_residential_address", "guardian_official_address",
    "notes",
  ];
  const values: unknown[] = [id, ...cols.map((c) => str(form, c))];
  const sets = cols.map((c, i) => `${c}=$${i + 2}`);
  const extra: [string, unknown][] = [
    // the column cannot be empty: "Not recorded" is kept as no disability noted
    ["has_disability", tri("has_disability") ?? false],
    ["status", status],
    ["aadhaar_number", digits("aadhaar_number")],
    ["aadhaar_media_id", media("aadhaar_media_id")],
    ["father_aadhaar_number", digits("father_aadhaar_number")],
    ["father_aadhaar_media_id", media("father_aadhaar_media_id")],
    ["father_income", money("father_income")],
    ["mother_aadhaar_number", digits("mother_aadhaar_number")],
    ["mother_aadhaar_media_id", media("mother_aadhaar_media_id")],
    ["mother_income", money("mother_income")],
    ["guardian_aadhaar_number", digits("guardian_aadhaar_number")],
    ["guardian_aadhaar_media_id", media("guardian_aadhaar_media_id")],
    ["guardian_income", money("guardian_income")],
    ["transport_mode", str(form, "transport_mode") || null],
  ];
  // Only the photographs the form actually sent: a page left open from before
  // they were on it must not wipe the ones on record.
  for (const col of ["photo_media_id", "father_photo_media_id",
                     "mother_photo_media_id", "guardian_photo_media_id",
                     "birth_certificate_media_id"]) {
    if (form.has(col)) extra.push([col, media(col)]);
  }
  if (form.has("birth_certificate_number")) {
    const number = str(form, "birth_certificate_number");
    if (number && number.length > 100)
      return { error: "The birth certificate number can be at most 100 characters." };
    extra.push(["birth_certificate_number", number]);
  }
  for (const [col, val] of extra) {
    values.push(val);
    sets.push(`${col}=$${values.length}`);
  }

  await query(
    `UPDATE students SET ${sets.join(", ")}, updated_at=now() WHERE id=$1`,
    values,
  );
  // Back to active from the dropdown: this year's enrolment has to be active
  // too, or the child shows in the student list but never on the register —
  // the register lists active enrolments, not active students.
  // 'graduated' here means the year-end run mistakenly graduated them (e.g. class
  // was the terminal one but the student is returning / was mis-classified) —
  // distinct from a student who truly left the school for good.
  if (status === "active" && existing.status !== "active") {
    await query(
      `UPDATE enrollments SET status = 'active'
        WHERE student_id = $1 AND status IN ('left', 'graduated')
          AND session_id = (SELECT id FROM academic_sessions WHERE is_current
                             ORDER BY sequence DESC LIMIT 1)`,
      [id]);
  }
  if (status === "active" && existing.status !== "active") {
    await ensureEnrolledThisSession(query, id);
    await logReturn(query, id, existing.status, user.uid, null);
  }
  // a child newly suspended is dated from today, with who did it
  if (status === "suspended" && existing.status !== "suspended") {
    await query(
      `UPDATE students SET left_on = $2, status_changed_by = $3, status_changed_at = now()
        WHERE id = $1`,
      [id, today(), user.uid]);
  }
  revalidatePath(`/students/${id}`);
  return { ok: "Saved." };
}

/** Quick update for just the transport_mode field without re-submitting the full form. */
export async function setTransportMode(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const mode = str(form, "transport_mode") ?? null;
  if (mode && !["rickshaw", "cycle", "walk"].includes(mode))
    return { error: "Invalid mode." };
  const existing = await one<{ center_id: number }>(
    "SELECT center_id FROM students WHERE id = $1", [id],
  );
  if (!existing) return { error: "Student not found." };
  if (!canTouchCenter(user, existing.center_id))
    return { error: "This student belongs to another centre." };
  await query("UPDATE students SET transport_mode = $1 WHERE id = $2", [mode, id]);
  revalidatePath(`/students/${id}`);
  revalidatePath("/students");
  return { ok: mode ? `Updated to ${mode}.` : "Cleared." };
}

/** Move a student to a different class inside the same session (correction / mid-session shift). */
export async function changeClass(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const enrollmentId = Number(form.get("enrollment_id"));
  const classLevelId = Number(form.get("class_level_id"));
  const row = await one<{ center_id: number; student_id: number }>(
    "SELECT center_id, student_id FROM enrollments WHERE id = $1", [enrollmentId],
  );
  if (!row) return { error: "Enrolment not found." };
  if (isTeaching(user.role)) return { error: "Only managers can move a student between classes." };
  if (!canTouchCenter(user, row.center_id))
    return { error: "This student belongs to another centre." };

  await query("UPDATE enrollments SET class_level_id = $2 WHERE id = $1",
    [enrollmentId, classLevelId]);
  revalidatePath(`/students/${row.student_id}`);
  return { ok: "Class updated." };
}

/**
 * Moves one child up a class inside the current session — the ready-now case,
 * which does not wait for the year-end run. The move is recorded so their path
 * through the year is still readable afterwards.
 */
export async function promoteNow(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (isTeaching(user.role)) return { error: "Only managers can promote a student." };

  const enrollmentId = Number(form.get("enrollment_id"));
  const reason = str(form, "reason");
  const recommendedBy = str(form, "recommended_by");
  const ptmId = form.get("ptm_interaction_id") ? Number(form.get("ptm_interaction_id")) : null;

  if (!recommendedBy || !(RECOMMENDERS as readonly string[]).includes(recommendedBy))
    return { error: "Say whose recommendation this is." };
  if (recommendedBy === PTM_RECOMMENDER && !ptmId)
    return { error: "Pick the parent meeting this came out of." };

  const row = await one<{
    center_id: number; student_id: number; session_id: number;
    class_level_id: number; class_sequence: number; status: string;
  }>(
    `SELECT e.center_id, e.student_id, e.session_id, e.class_level_id, e.status,
            cl.sequence AS class_sequence
       FROM enrollments e JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE e.id = $1`, [enrollmentId]);
  if (!row) return { error: "Enrolment not found." };
  if (!canTouchCenter(user, row.center_id))
    return { error: "This student belongs to another centre." };
  if (row.status !== "active") return { error: "This enrolment is no longer active." };

  const next = await one<{ id: number; name: string }>(
    `SELECT id, name FROM class_levels
      WHERE is_active AND sequence > $1 ORDER BY sequence LIMIT 1`,
    [row.class_sequence]);
  if (!next)
    return { error: "This is the highest class — the child graduates at the end of the session." };

  if (ptmId) {
    const meeting = await one<{ id: number }>(
      "SELECT id FROM ptm_interactions WHERE id = $1 AND student_id = $2",
      [ptmId, row.student_id]);
    if (!meeting) return { error: "That meeting is not this child's." };
  }

  await tx(async (c) => {
    await c.query("UPDATE enrollments SET class_level_id = $2 WHERE id = $1",
      [enrollmentId, next.id]);
    await c.query(
      `INSERT INTO promotion_moves (student_id, enrollment_id, session_id,
          from_class_level_id, to_class_level_id, decision, basis, reason,
          recommended_by, ptm_interaction_id, moved_by)
       VALUES ($1,$2,$3,$4,$5,'promoted','manual',$6,$7,$8,$9)`,
      [row.student_id, enrollmentId, row.session_id, row.class_level_id, next.id,
       reason, recommendedBy, ptmId, user.uid]);
  });

  revalidatePath(`/students/${row.student_id}`);
  revalidatePath("/students");
  return { ok: `Moved up to ${next.name}.` };
}

/**
 * Whether this child should move up at the end of the session, and why, in the
 * teacher's own words. The class teacher, the centre manager and the office can
 * all set it; the last person to do so is recorded, and everyone who can open
 * the child's page sees the remark.
 */
export async function setPromotionDecision(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const enrollmentId = Number(form.get("enrollment_id"));
  const decision = String(form.get("promotion_decision"));
  const remarks = str(form, "promotion_remarks");
  if (!["promote", "retain", "hold"].includes(decision))
    return { error: "Choose promote, retain or hold." };
  if (decision !== "promote" && !remarks)
    return { error: "Say why — a child kept back or put on hold needs a remark the office can read." };

  const row = await one<{
    center_id: number; student_id: number; session_id: number; class_level_id: number; status: string;
  }>(
    "SELECT center_id, student_id, session_id, class_level_id, status FROM enrollments WHERE id = $1",
    [enrollmentId]);
  if (!row) return { error: "Enrolment not found." };
  if (!canTouchCenter(user, row.center_id))
    return { error: "This student belongs to another centre." };
  if (user.role === "mentor" || user.role === "auditor")
    return { error: "Only the class teacher, the centre manager or the office can set this." };
  if (isTeaching(user.role)) {
    const allotted = await one<{ id: number }>(
      `SELECT id FROM teacher_classes
        WHERE user_id = ANY($1::bigint[]) AND session_id = $2 AND class_level_id = $3`,
      [effectiveTeacherIds(user), row.session_id, row.class_level_id]);
    if (!allotted) return { error: "You are not allotted to this class. Ask your centre manager." };
  }

  await query(
    `UPDATE enrollments
        SET promotion_decision = $2, promotion_remarks = $3, promote_to_class_id = NULL,
            promotion_marked_by = $4, promotion_marked_at = now()
      WHERE id = $1`,
    [enrollmentId, decision, remarks, user.uid]);
  revalidatePath(`/students/${row.student_id}`);
  return { ok: "Saved. The office can now see your remark." };
}


/** The class teacher, the centre manager or the office — never a mentor or auditor. */
/**
 * The teacher's say on a whole class at once: tick the children, choose
 * promote / retain / hold, one remark for all of them. Each child is checked
 * on its own with the same rules as the single-child card, and either every
 * child is saved or none is. Promote also places the child in next session's class; retain and hold only record the decision — the year-end run
 * is still what moves a child to the next class.
 */
export async function bulkSetPromotion(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const ids = [...new Set(form.getAll("enrollment_id").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const decision = String(form.get("promotion_decision"));
  const remarks = str(form, "promotion_remarks");
  const targetRaw = Number(form.get("target_class_id"));
  const target = decision === "promote" && Number.isInteger(targetRaw) && targetRaw > 0 ? targetRaw : null;
  if (ids.length === 0) return { error: "Tick at least one student first." };
  if (ids.length > 300) return { error: "That is too many at once. Do the class in two goes." };
  if (!["promote", "retain", "hold", "request"].includes(decision))
    return { error: "Choose what should happen to these children." };
  if ((decision === "retain" || decision === "hold") && !remarks)
    return { error: "Say why — children kept back or put on hold need a remark the office can read." };
  if (user.role === "mentor" || user.role === "auditor")
    return { error: "Only the class teacher, the centre manager or the office can set this." };

  const session = await currentSession();
  const rows = await query<{ id: number; center_id: number; session_id: number; class_level_id: number; sequence: number }>(
    `SELECT e.id, e.center_id, e.session_id, e.class_level_id, cl.sequence
       FROM enrollments e JOIN students s ON s.id = e.student_id
       JOIN class_levels cl ON cl.id = e.class_level_id
      WHERE e.id = ANY($1::bigint[]) AND e.status = 'active' AND s.status = 'active'`, [ids]);
  if (rows.length !== ids.length)
    return { error: "Some of these children are no longer on the roll. Reload the page and try again." };
  if (!session || rows.some((r) => r.session_id !== session.id))
    return { error: "These are not this session's students. Reload the page." };
  if (rows.some((r) => !canTouchCenter(user, r.center_id)))
    return { error: "Some of these students belong to another centre." };
  if (isTeaching(user.role)) {
    const mine = await query<{ class_level_id: number }>(
      `SELECT class_level_id FROM teacher_classes WHERE user_id = ANY($1::bigint[]) AND session_id = $2`,
      [effectiveTeacherIds(user), session.id]);
    const ok = new Set(mine.map((m) => Number(m.class_level_id)));
    if (rows.some((r) => !ok.has(Number(r.class_level_id))))
      return { error: "You are not allotted to one of these classes. Ask your centre manager." };
  }

  // mid-session: nobody moves and nothing is decided until a manager approves
  if (decision === "request") return fileRequests(user.uid, session.id, rows, targetRaw, remarks);

  // the class they are promoted to must be a real class above the one they are in
  if (target !== null) {
    const t = await one<{ sequence: number }>(
      "SELECT sequence FROM class_levels WHERE id = $1 AND is_active", [target]);
    if (!t) return { error: "That class does not exist. Reload the page and try again." };
    if (rows.some((r) => Number(t.sequence) <= Number(r.sequence)))
      return { error: "Choose a class above the one these children are in." };
  }

  // children who have already been moved cannot be decided again from here
  const already = await query<{ id: number }>(
    `SELECT m.enrollment_id AS id FROM promotion_moves m
       JOIN enrollments e ON e.id = m.enrollment_id
      WHERE m.enrollment_id = ANY($1::bigint[])
        -- only a move into a later session; a mid-session move up does not settle the year end
        AND EXISTS (SELECT 1 FROM enrollments nx JOIN academic_sessions ns ON ns.id = nx.session_id
                     WHERE nx.student_id = e.student_id
                       AND ns.sequence > (SELECT sequence FROM academic_sessions WHERE id = e.session_id))`, [ids]);
  if (already.length > 0)
    return { error: `${already.length} of these children have already been moved to the next class. Reload the page.` };

  // the session the children move into, when a teacher promotes them
  const nextSession = decision === "promote" ? await one<{ id: number; name: string; start_date: string }>(
    `SELECT id, name, start_date FROM academic_sessions
      WHERE sequence > (SELECT sequence FROM academic_sessions WHERE id = $1)
      ORDER BY sequence LIMIT 1`, [session.id]) : null;

  // promote only into classes that have a teacher allotted for the next session
  if (decision === "promote" && nextSession) {
    const ladder = await query<{ id: number; sequence: number; name: string }>(
      "SELECT id, sequence, name FROM class_levels WHERE is_active ORDER BY sequence");
    const need = new Map<string, { centerId: number; classId: number; name: string }>();
    for (const r of rows) {
      const to = (target ? ladder.find((l) => Number(l.id) === target) : undefined)
        ?? ladder.find((l) => l.sequence > Number(r.sequence));
      if (to) need.set(`${r.center_id}-${to.id}`, { centerId: Number(r.center_id), classId: Number(to.id), name: to.name });
    }
    const missing: string[] = [];
    for (const n of need.values()) {
      const has = await one<{ id: number }>(
        `SELECT id FROM teacher_classes WHERE session_id = $1 AND class_level_id = $2
          AND (center_id = $3 OR user_id IN (SELECT user_id FROM user_centers WHERE center_id = $3)) LIMIT 1`,
        [nextSession.id, n.classId, n.centerId]);
      if (!has) missing.push(n.name);
    }
    if (missing.length > 0)
      return { error: `${[...new Set(missing)].join(", ")} has no teacher allotted for ${nextSession.name} yet. `
        + "Ask your centre manager or the office to allot the class first, then promote." };
  }

  const moved = await tx(async (c) => {
    await c.query(
      `UPDATE enrollments
          SET promotion_decision = $2, promotion_remarks = $3, promote_to_class_id = $5,
              promotion_marked_by = $4, promotion_marked_at = now()
        WHERE id = ANY($1::bigint[])`,
      [ids, decision, remarks, user.uid, target]);
    if (decision !== "promote" || !nextSession) return 0;

    // promoting moves the child into the next class of the next session straight away;
    // this session's enrolment stays as it is until the year-end run closes it
    const { rows: ladder } = await c.query<{ id: number; sequence: number }>(
      "SELECT id, sequence FROM class_levels WHERE is_active ORDER BY sequence");
    const { rows: kids } = await c.query<{
      id: number; student_id: number; class_level_id: number; center_id: number; section: string | null;
    }>("SELECT id, student_id, class_level_id, center_id, section FROM enrollments WHERE id = ANY($1::bigint[])", [ids]);
    let n = 0;
    for (const k of kids) {
      const here = rows.find((r) => Number(r.id) === Number(k.id))!;
      const to = (target ? ladder.find((l) => Number(l.id) === target) : undefined)
        ?? ladder.find((l) => l.sequence > Number(here.sequence));
      if (!to) continue; // top class: the year-end run passes them out
      const ins = await c.query(
        `INSERT INTO enrollments (student_id, session_id, class_level_id, center_id, section, enrolled_on, source)
         VALUES ($1,$2,$3,$4,$5,$6,'promoted')
         ON CONFLICT (student_id, session_id) DO NOTHING`,
        [k.student_id, nextSession.id, to.id, k.center_id, k.section, nextSession.start_date]);
      if (ins.rowCount === 0) continue; // already has a place next session; leave it alone
      await c.query(
        `INSERT INTO promotion_moves (student_id, enrollment_id, session_id, from_class_level_id,
            to_class_level_id, decision, basis, moved_by, reason)
         VALUES ($1,$2,$3,$4,$5,'promoted','manual',$6,$7)`,
        [k.student_id, k.id, session.id, k.class_level_id, to.id, user.uid, remarks || null]);
      n++;
    }
    return n;
  });
  revalidatePath("/promotion");
  revalidatePath("/students");
  if (decision === "promote")
    return { ok: nextSession && moved > 0
      ? `Done: ${moved} ${moved === 1 ? "student is" : "students are"} promoted and placed in the next class for ${nextSession.name}.`
      : `Saved: ${ids.length} ${ids.length === 1 ? "student" : "students"} marked to be promoted.` };
  const word = decision === "retain" ? "to stay in the same class" : "on hold";
  return { ok: `Saved: ${ids.length} ${ids.length === 1 ? "student" : "students"} marked ${word}.` };
}

async function canWorkOnChild(
  user: Awaited<ReturnType<typeof requireUser>>, studentId: number,
): Promise<string | null> {
  const child = await one<{ center_id: number; session_id: number | null; class_level_id: number | null }>(
    `SELECT s.center_id, e.session_id, e.class_level_id
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id
        AND e.session_id = (SELECT id FROM academic_sessions WHERE is_current LIMIT 1)
      WHERE s.id = $1`, [studentId]);
  if (!child) return "Student not found.";
  if (!canTouchCenter(user, child.center_id)) return "This student belongs to another centre.";
  if (user.role === "mentor" || user.role === "auditor")
    return "Only the class teacher, the centre manager or the office can do this.";
  if (isTeaching(user.role)) {
    const allotted = child.session_id && child.class_level_id && await one<{ id: number }>(
      `SELECT id FROM teacher_classes
        WHERE user_id = ANY($1::bigint[]) AND session_id = $2 AND class_level_id = $3`,
      [effectiveTeacherIds(user), child.session_id, child.class_level_id]);
    if (!allotted) return "You are not allotted to this class. Ask your centre manager.";
  }
  return null;
}

/**
 * "This child will be away from here to there, because ...". While it runs the
 * child is not counted as having stopped coming; if they are not back within
 * 7 days of the end date they go off the roll with this reason on them.
 */
export async function addAbsenceNote(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const studentId = Number(form.get("student_id"));
  const start = str(form, "start_date");
  const end = str(form, "end_date");
  const reason = str(form, "reason");
  if (!start || !end) return { error: "Give the first and the last day of the absence." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end))
    return { error: "Those dates are not valid." };
  if (end < start) return { error: "The last day cannot be before the first day." };
  if (!(PLANNED_ABSENCE_REASONS as readonly string[]).includes(reason ?? ""))
    return { error: "Choose why the child will be away." };
  const denied = await canWorkOnChild(user, studentId);
  if (denied) return { error: denied };

  await query(
    `INSERT INTO student_absence_notes (student_id, start_date, end_date, reason, created_by)
     VALUES ($1,$2,$3,$4,$5)`, [studentId, start, end, reason, user.uid]);
  revalidatePath(`/students/${studentId}`);
  return { ok: "Saved. The child will not be taken off the roll while away; if they are not back within 7 days of the last day, they will be." };
}

export async function cancelAbsenceNote(_prev: unknown, form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const note = await one<{ student_id: number }>(
    "SELECT student_id FROM student_absence_notes WHERE id = $1 AND cancelled_at IS NULL", [id]);
  if (!note) return { error: "That note is already gone." };
  const denied = await canWorkOnChild(user, note.student_id);
  if (denied) return { error: denied };
  await query("UPDATE student_absence_notes SET cancelled_at = now() WHERE id = $1", [id]);
  revalidatePath(`/students/${note.student_id}`);
  return { ok: "Removed." };
}


/**
 * Takes a child off the roll, with the reason and the date it happened. Restricted
 * to administrators: a centre cannot quietly drop a student it is measured on.
 * The current enrolment is closed too, so the register stops expecting them.
 */
export async function markDropout(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!canMarkDropout(user.role))
    return { error: "Only an administrator can mark a student as dropped out." };

  const id = Number(form.get("id"));
  const reason = str(form, "dropout_reason");
  const remarks = str(form, "dropout_remarks");
  const on = str(form, "dropout_date") ?? today();
  if (!reason) return { error: "Give a reason — it is what the follow-up works from." };
  if (!isDropoutReason(reason))
    return { error: "Choose one of the listed reasons." };
  // "Other" says nothing on its own; the remarks are the reason in that case
  if (reason === "Other" && !remarks)
    return { error: "Choose Other only with a note saying what happened." };

  const existing = await one<{ center_id: number; status: string }>(
    "SELECT center_id, status FROM students WHERE id = $1", [id]);
  if (!existing) return { error: "Student not found." };
  if (existing.status === "dropped") return { error: "This student is already marked dropped out." };

  await tx(async (c) => {
    await c.query(
      `UPDATE students SET status = 'dropped', dropout_reason = $2, dropout_date = $3,
          dropout_remarks = $4, dropout_marked_by = $5, dropout_marked_at = now(),
          updated_at = now() WHERE id = $1`,
      [id, reason, on, remarks, user.uid]);
    await c.query(
      "UPDATE enrollments SET status = 'left' WHERE student_id = $1 AND status = 'active'",
      [id]);
  });

  revalidatePath(`/students/${id}`);
  revalidatePath("/students");
  return { ok: "Marked as dropped out." };
}

/** Undoes a drop-out — the child came back. */
export async function reinstateStudent(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!canMarkDropout(user.role))
    return { error: "Only an administrator can bring a dropped-out student back." };

  const id = Number(form.get("id"));
  const session = await currentSession();
  const existing = await one<{ status: string; dropout_reason: string | null }>(
    "SELECT status, dropout_reason FROM students WHERE id = $1", [id]);
  if (!existing) return { error: "Student not found." };
  if (existing.status !== "dropped") return { error: "This student is not marked dropped out." };

  await tx(async (c) => {
    await c.query(
      `UPDATE students SET status = 'active', dropout_reason = NULL, dropout_date = NULL,
          dropout_remarks = NULL, dropout_marked_by = NULL, dropout_marked_at = NULL,
          updated_at = now() WHERE id = $1`, [id]);
    if (session)
      await c.query(
        `UPDATE enrollments SET status = 'active'
          WHERE student_id = $1 AND session_id = $2 AND status = 'left'`,
        [id, session.id]);
    await ensureEnrolledThisSession(c.query.bind(c), id);
    await logReturn(c.query.bind(c), id, "dropped", user.uid, existing.dropout_reason);
  });

  revalidatePath(`/students/${id}`);
  revalidatePath("/students");
  return { ok: "Back on the roll." };
}

/**
 * Put a child in section M or E for this year. The office's decision, so an
 * admin or super admin only; it changes the current enrolment and nothing else.
 */
export async function changeSection(_prev: unknown, form: FormData) {
  const user = await requireUser();
  if (!canChangeSection(user.role))
    return { error: "Only an admin or super admin can change a section." };

  const enrollmentId = Number(form.get("enrollment_id"));
  const section = String(form.get("section") ?? "");
  if (!isSection(section)) return { error: "The section is M or E." };

  const row = await one<{ student_id: number; section: string | null }>(
    "SELECT student_id, section FROM enrollments WHERE id = $1", [enrollmentId]);
  if (!row) return { error: "Enrolment not found." };
  if (row.section === section) return { ok: `Already in section ${section}.` };

  await query("UPDATE enrollments SET section = $2 WHERE id = $1", [enrollmentId, section]);
  revalidatePath("/students");
  revalidatePath(`/students/${row.student_id}`);
  return { ok: `Moved to section ${section}.` };
}
