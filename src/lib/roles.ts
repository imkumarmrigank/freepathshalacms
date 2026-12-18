export type Role =
  | "super_admin"
  | "admin"
  | "mentor"
  | "center_manager"
  | "teacher"
  | "backup_teacher"
  | "auditor"
  | "sports_teacher"
  | "computer_teacher"
  | "misc_teacher"
  | "store_manager"
  | "rider";

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  mentor: "Mentor",
  center_manager: "Centre Manager",
  teacher: "Teacher",
  backup_teacher: "Backup Teacher",
  auditor: "Auditor",
  sports_teacher: "Sports Teacher",
  computer_teacher: "Computer Teacher",
  misc_teacher: "Misc Teacher",
  store_manager: "Store Manager",
  rider: "Rider",
};

export const ROLE_BLURB: Record<Role, string> = {
  super_admin: "Everything, including sessions, classes, promotion and centres.",
  admin: "Every centre — students, staff, attendance, supplies and reports.",
  mentor: "Parent meetings, follow-ups and progress reports, across every centre.",
  center_manager: "One centre: its teachers, students, timetable and register.",
  teacher: "One centre: marks the register, records PTMs, writes teaching plans.",
  backup_teacher: "Stands in for an absent teacher at whichever centre is assigned.",
  auditor: "Visits centres, rates them, and leaves suggestions to act on.",
  sports_teacher: "Goes to any centre: runs its games, the sports register, tests and talent.",
  computer_teacher: "Goes to any centre: runs its computer classes, the computer register, tests and talent.",
  misc_teacher: "Visits any centre: drawing, music or other specialist subjects.",
  store_manager: "Manages supplies — stock overview and distribution to students.",
  rider: "One centre: checks in and out there, and nothing else.",
};

/** Roles that work across every centre rather than being pinned to one. */
export function isGlobalRole(role: Role) {
  return role === "super_admin" || role === "admin" || role === "mentor"
    || role === "auditor" || role === "sports_teacher" || role === "computer_teacher" || role === "misc_teacher";
}

/** Structural settings — sessions, classes, promotion, centres, admins. */
export function canAdminister(role: Role) {
  return role === "super_admin";
}

/** Who the office may allot further centres to, on top of their own. */
export function canWorkAtSeveralCentres(role: Role) {
  return role === "teacher" || role === "center_manager";
}

/** Does the day-to-day work of a class: register, marks, plans. */
export function isTeaching(role: Role) {
  return role === "teacher" || role === "backup_teacher";
}

/**
 * Who each role may create.
 *   super admin -> anyone, including admins
 *   admin       -> mentors, managers, teachers and backup teachers
 *   manager     -> teachers at their own centre
 */
export const CREATABLE_ROLES: Record<Role, Role[]> = {
  super_admin: ["super_admin", "admin", "mentor", "center_manager", "teacher",
    "backup_teacher", "auditor", "sports_teacher", "computer_teacher", "misc_teacher",
    "store_manager", "rider"],
  admin: ["mentor", "center_manager", "teacher", "backup_teacher", "auditor",
    "sports_teacher", "computer_teacher", "misc_teacher", "store_manager", "rider"],
  mentor: [],
  center_manager: ["teacher"],
  teacher: [],
  backup_teacher: [],
  auditor: [],
  sports_teacher: [],
  computer_teacher: [],
  misc_teacher: [],
  store_manager: [],
  rider: [],
};

export function canCreateRole(actor: Role, target: Role) {
  return CREATABLE_ROLES[actor].includes(target);
}
export function canManageStaff(role: Role) {
  return CREATABLE_ROLES[role].length > 0;
}

/**
 * Which roles belong to one centre. Admins and mentors span the organisation, and
 * a backup teacher goes wherever they are assigned — none of them has a home centre.
 */
export function needsCentre(role: Role) {
  return role === "center_manager" || role === "teacher" || role === "rider";
}

/** Only the super admin opens a new centre; an admin maintains existing ones. */
export function canCreateCentre(role: Role) {
  return role === "super_admin" || role === "admin";
}

/** Centres, and the supply chain from HQ to centre to student. */
export function canManageSupplies(role: Role) {
  return can(role, "supplies");
}

/** Only HQ-level roles record goods in and dispatch them to a centre. */
export function canManageHqStock(role: Role) {
  return role === "super_admin" || role === "admin";
}

/**
 * Publishing to every centre's calendar at once — a holiday the whole
 * organisation observes. A mentor works across centres but does not set the
 * organisation's calendar, and a centre manager speaks only for their own.
 */
export function canPostToAllCentres(role: Role) {
  return role === "super_admin" || role === "admin";
}

/**
 * Declaring a holiday or a closure — the events that call off a day's teaching
 * and stop the register expecting anyone. A centre manager runs their centre
 * but does not decide it is shut, so they keep feasts, activities and events
 * and lose these two.
 */
export function canSetHolidays(role: Role) {
  return role === "super_admin" || role === "admin" || role === "mentor";
}

/** Standing a backup teacher in for someone is an admin decision. */
export function canAssignCoverage(role: Role) {
  return role === "super_admin" || role === "admin";
}

/**
 * Granting or refusing leave. A centre manager runs the centre's day but does
 * not decide who is paid to be away from it, so this stays with the office.
 */
export function canDecideLeave(role: Role) {
  return role === "super_admin" || role === "admin";
}

/* ------------------------------------------------------------ feature gates */

/**
 * A mentor's remit is deliberately narrow, so features are named rather than
 * inferred from "is this person senior enough".
 */
export type Feature =
  | "students" | "attendance" | "timetable" | "teachingPlans" | "exams"
  | "progressReports" | "calendar" | "ptm" | "followUps" | "supplies"
  | "statistics" | "reports" | "staff" | "centres" | "coverage" | "ownCheckIn"
  | "counselling" | "teacherRemarks" | "messages"
  // audits: "audits" is the auditor's own work — rating a centre and raising
  // suggestions. "auditReports" is reading them. A centre reads its own report
  // and answers its own suggestions; it never scores itself.
  | "audits" | "auditReports"
  // leave: asking for time off is the teacher's own; answering it is the
  // administrator's. Two names, because almost nobody holds both.
  | "leave" | "leaveApprovals"
  // centreFeedback: the mentor's own account of a centre they work with.
  // Reading it back is an administrator's business, so it is a second name.
  | "centreFeedback" | "centreFeedbackReports"
  // sports: running a centre's games — the register, tests, and talent.
  | "sports"
  // computer: the same remit as sports, for a centre's computer classes.
  | "computer"
  | "syllabus";

/** One explicit list per role — no inference, so a gate is read, not deduced. */
const FEATURES: Record<Role, Feature[]> = {
  super_admin: [
    "students", "attendance", "timetable", "exams", "progressReports",
    "calendar", "ptm", "followUps", "supplies", "statistics", "reports",
    "staff", "centres", "coverage", "counselling", "teacherRemarks", "messages",
    "audits", "auditReports", "leaveApprovals", "centreFeedbackReports", "syllabus",
    "sports", "computer",
  ],
  admin: [
    "students", "attendance", "timetable", "exams", "progressReports",
    "calendar", "ptm", "followUps", "supplies", "statistics", "reports",
    "staff", "centres", "coverage", "counselling", "teacherRemarks", "messages",
    "audits", "auditReports", "leaveApprovals", "centreFeedbackReports", "syllabus",
    "sports", "computer",
  ],
  // the whole point of the mentor role is that this list is short
  mentor: [
    "ptm", "followUps", "progressReports", "students", "calendar", "statistics",
    "counselling", "teacherRemarks", "messages", "attendance", "centreFeedback",
  ],
  center_manager: [
    "students", "attendance", "timetable", "teachingPlans", "exams", "progressReports",
    "calendar", "ptm", "followUps", "supplies", "statistics", "reports",
    "staff", "ownCheckIn", "leave", "counselling", "messages", "auditReports", "syllabus",
  ],
  teacher: [
    "students", "attendance", "timetable", "teachingPlans", "exams", "progressReports",
    "calendar", "ptm", "followUps", "reports", "ownCheckIn", "leave", "counselling",
    "messages", "auditReports", "syllabus",
  ],
  backup_teacher: [
    "students", "attendance", "timetable", "teachingPlans", "exams", "progressReports",
    "calendar", "ptm", "followUps", "reports", "ownCheckIn", "leave", "counselling",
    "messages", "auditReports", "syllabus",
  ],
  // Deliberately the shortest list in the file. An auditor judges centres; they
  // do not run one, and they see nothing of a child beyond the roll numbers on
  // the day of a visit.
  auditor: ["audits", "auditReports", "calendar", "messages"],
  // A sports teacher sees a child only as a player: the sports pages carry the
  // names they need, and nothing of the classroom record comes with them.
  sports_teacher: ["sports", "calendar", "messages"],
  computer_teacher: ["computer", "calendar", "messages"],
  // Misc teachers (computer, drawing, music, etc.) have the same base access
  // as sports teachers; super_admin can grant extra pages via menu access.
  // Misc teachers (computer, drawing, music, etc.) visit any centre like a
  // sports teacher — they mark the subject register and see students there.
  misc_teacher: ["students", "attendance", "calendar", "messages"],
  // A store manager's remit is the supply chain only.
  store_manager: ["supplies"],
  // The shortest list there is: a rider proves they were at the centre.
  rider: ["ownCheckIn"],
};

export function can(role: Role, feature: Feature): boolean {
  return FEATURES[role].includes(feature);
}

/**
 * Marking the register is the centre's own work. A mentor reads it — they need
 * to know whether the child they are about to ring has been coming in — but a
 * visitor does not record who was in the room.
 */
export function canMarkAttendance(role: Role) {
  return role !== "mentor" && role !== "auditor";
}

/** Mentors and non-teaching roles can edit students; teachers read-only. */
export function canEditStudents(role: Role) {
  return !isTeaching(role);
}

/**
 * Admitting a student. Teachers pass the details to their manager, and a mentor
 * only ever reads the roll — so this is narrower than canEditStudents.
 */
export function canAdmitStudents(role: Role) {
  return role === "super_admin" || role === "admin" || role === "center_manager";
}

/** Which section, M or E, a child sits in — set by the office. */
export function canChangeSection(role: Role) {
  return role === "super_admin" || role === "admin";
}

/** Moving a child between centres: the office decides, neither centre does. */
export function canTransferStudents(role: Role) {
  return role === "super_admin" || role === "admin";
}

/** Taking a child off the roll is an administrator's decision, never a centre's. */
export function canMarkDropout(role: Role) {
  return role === "super_admin" || role === "admin";
}

/* ---------------------------------------------------------------- audits */

/** Rates a centre and raises suggestions. Only the auditor does the visit. */
export function canConductAudit(role: Role) {
  return role === "auditor";
}

/**
 * Scheduling a visit, and appointing the auditor who makes it. Deliberately not
 * the auditor's own — an auditor who picks their own dates and centres is not
 * auditing, and a surprise visit is only a surprise if the centre cannot learn
 * of it from the person being audited.
 */
export function canScheduleVisits(role: Role) {
  return role === "super_admin" || role === "admin";
}

/** Reworking the checklist itself, and the weighting behind the award. */
export function canEditAuditCriteria(role: Role) {
  return role === "super_admin";
}

/**
 * Answering a suggestion: what the centre did about it. The manager owns the
 * item, but a teacher who did the work can say so.
 */
export function canAnswerSuggestions(role: Role) {
  return role === "center_manager" || isTeaching(role);
}

/** Reads every centre's audit history rather than just their own. */
export function seesAllAudits(role: Role) {
  return role === "super_admin" || role === "admin" || role === "auditor";
}

/**
 * Who may read a filed audit report for any centre.
 *
 * Wider than {@link seesAllAudits} by one role: a mentor works across every
 * centre and needs to know what an auditor found at each, but has no business
 * in a visit that is still being written — this reads filed reports only.
 */
export function readsAllAuditReports(role: Role) {
  return seesAllAudits(role) || role === "mentor";
}

/* -------------------------------------------------------------- syllabus */

/**
 * Setting what is to be taught. Centrally decided so that twelve centres
 * teaching Class 1 Hindi are teaching the same Class 1 Hindi — a teacher
 * follows the syllabus and records progress against it, but does not rewrite it.
 */
export function canEditSyllabus(role: Role) {
  return role === "super_admin" || role === "admin";
}

/** Recording how far a centre has got. The teacher's own work. */
export function canMarkSyllabus(role: Role) {
  return role === "center_manager" || isTeaching(role);
}
