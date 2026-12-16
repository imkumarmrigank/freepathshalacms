import type { Role } from "./roles";

/** Report catalogue — shared by the page, the client filters and the export route. */
export type ReportFilter =
  | "dates" | "center" | "class" | "session" | "role"
  /** Day, week or month — how the rows of a running report are bucketed. */
  | "groupBy"
  /** active / suspended / graduated / all */
  | "enrollmentStatus"
  /** 1 / 2 / 3 / all — syllabus term */
  | "term"
  /** YYYY-MM: only rows whose date falls in that month */
  | "month"
  /** suspended / inactive / dropped: which off-roll status to list */
  | "offRollStatus"
  /** suspended / graduated: what a reactivated child had been before coming back */
  | "wasStatus"
  /** the promotion report's own choices: preview or recorded, totals or names, and what to narrow by */
  | "promotion";

/** The buckets a cumulative attendance report can be added up over. */
export const GROUP_BY = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
] as const;

export type GroupBy = (typeof GROUP_BY)[number]["value"];

export function groupByOf(v: string | null | undefined): GroupBy {
  return v === "week" || v === "month" ? v : "day";
}

export type ReportMeta = {
  key: string;
  label: string;
  group: string;
  description: string;
  filters: ReportFilter[];
  /** Only these roles may run it; omitted means everyone with reports access. */
  roles?: Role[];
};

export const REPORTS: ReportMeta[] = [
  {
    key: "dropouts",
    label: "Children who left",
    group: "Students",
    description:
      "Every child taken off the roll in the period: the reason given, the remarks, "
      + "and which administrator recorded it.",
    filters: ["dates", "center", "class"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "dropout-reasons",
    label: "Why children leave",
    group: "Students",
    description:
      "The same departures counted by reason and by centre, so a pattern shows before "
      + "it becomes a term's worth of empty seats.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "age-gender-mix",
    label: "Children by age and sex",
    group: "Students",
    description:
      "Who is on the roll today, counted by age band and by sex, centre by centre — "
      + "with the average age, and the children whose date of birth is missing.",
    filters: ["center", "class", "session"],
  },
  {
    key: "suspended-students",
    label: "Suspended, inactive and dropped students",
    group: "Students",
    description:
      "Every child currently suspended, inactive or dropped, with a status column: their last centre and class, since when, and why. "
      + "Pick a month to see only those off the roll since then.",
    filters: ["center", "class", "offRollStatus", "month"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "passed-out-students",
    label: "Passed out students",
    group: "Students",
    description:
      "Children who have moved on from the centre to a formal school, with where they went.",
    filters: ["center", "class", "month"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "promotion-report",
    label: "Promotion report",
    group: "Students",
    description:
      "Promotion centre by centre or student by student. Preview shows what a year-end run would do to "
      + "every active child and moves nobody. Promoted so far lists the moves actually recorded between the two dates.",
    filters: ["session", "center", "class", "promotion", "dates"],
    roles: ["super_admin"],
  },
  {
    key: "recovered-students",
    label: "Recovered students",
    group: "Students",
    description:
      "Every child who is back on the roll after being inactive, suspended, dropped or passed out: "
      + "when they came back, what they had been, their centre and class, and who brought them back. "
      + "The dates are the day they came back.",
    filters: ["dates", "center", "class", "wasStatus"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "student-transfers",
    label: "Transfers between centres",
    group: "Students",
    description:
      "Every child moved from one centre to another in the period: from where, to where, any "
      + "change of class, the reason, who made the move and what records went with the child.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "student-attendance-summary",
    label: "Student attendance summary",
    group: "Attendance",
    description:
      "One row per student for the chosen period: days present, absent, late, on leave, and the attendance percentage.",
    filters: ["dates", "center", "class", "session"],
  },
  {
    key: "absent-with-reason",
    label: "Absent children, with the reason",
    group: "Attendance",
    description:
      "Every absence in the period, child by child and day by day: the reason the "
      + "teacher chose, their remarks, who marked it, and the family's phone number.",
    filters: ["dates", "center", "class"],
  },
  {
    key: "student-attendance-register",
    label: "Student attendance register",
    group: "Attendance",
    description:
      "The day-by-day register — students down the side, dates across the top. Best for a week or a month.",
    filters: ["dates", "center", "class", "session", "enrollmentStatus"],
  },
  {
    key: "student-attendance-trend",
    label: "Student attendance over time",
    group: "Attendance",
    description:
      "Attendance added up day by day, week by week or month by month, one line per centre, "
      + "with the running total across the whole period.",
    filters: ["dates", "center", "class", "session", "groupBy"],
  },
  {
    key: "staff-attendance-trend",
    label: "Staff attendance over time",
    group: "Attendance",
    description:
      "The same for teachers and centre managers: how many were on duty each day, week or month, "
      + "centre by centre, with the running total.",
    filters: ["dates", "center", "role", "groupBy"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "staff-attendance-summary",
    label: "Staff attendance summary",
    group: "Attendance",
    description:
      "Teachers and centre managers: days present, late, absent and hours logged over the period.",
    filters: ["dates", "center", "role"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "staff-attendance-register",
    label: "Staff attendance register",
    group: "Attendance",
    description:
      "The day-by-day register for staff — people down the side, dates across the top, and the "
      + "check-in and check-out time in each square instead of a present mark.",
    filters: ["dates", "center", "role"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "staff-attendance-detail",
    label: "Staff attendance — day by day",
    group: "Attendance",
    description:
      "Every punch in the period with times, hours, distance from the centre and any manual override.",
    filters: ["dates", "center", "role"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "counselling-referrals",
    label: "Counselling referrals",
    group: "Parents & support",
    description:
      "Every child a teacher has referred to the mentor: the reasons ticked, what the teacher "
      + "wrote, how urgent, who has it, the day it was picked up, each step the mentor took "
      + "with its date, how long it has been open and how it ended.",
    filters: ["dates", "center", "class"],
  },
  {
    key: "counselling-summary",
    label: "Counselling — reasons and load",
    group: "Parents & support",
    description:
      "How many referrals each centre has raised, broken down by reason, with how many are "
      + "still waiting on the mentor and how long they have been waiting.",
    filters: ["dates", "center"],
  },
  {
    key: "students-by-class",
    label: "Students by class and centre",
    group: "Students",
    description: "Head count for each class at each centre, with boys/girls and the centre total.",
    filters: ["center", "session"],
  },
  {
    key: "student-roster",
    label: "Student roster",
    group: "Students",
    description:
      "Every admission detail for each child — photographs, Aadhaar, birth certificate, father, "
      + "mother and guardian — with links to the uploaded files.",
    filters: ["center", "class", "session"],
  },
  {
    key: "admissions",
    label: "Admissions in the period",
    group: "Students",
    description: "Who joined between the two dates, and whether it was a new or mid-session admission.",
    filters: ["dates", "center", "class", "session"],
  },
  {
    key: "supplies-stock",
    label: "Supplies stock by centre",
    group: "Supplies",
    description: "Received, given out and in hand for every item, centre by centre.",
    filters: ["center"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "hq-stock",
    label: "Headquarters stock",
    group: "Supplies",
    description:
      "What has been received at headquarters, what has gone out to centres, and what is left.",
    filters: [],
    roles: ["super_admin", "admin"],
  },
  {
    key: "hq-receipts",
    label: "Goods received at HQ",
    group: "Supplies",
    description:
      "Every consignment received at headquarters — item, quantity, supplier, invoice, unit cost and value.",
    filters: ["dates"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "supplies-dispatched",
    label: "Supplies sent to centres",
    group: "Supplies",
    description:
      "Every dispatch from headquarters to a centre — date, centre, item, quantity, challan and value.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "supplies-by-centre",
    label: "Centre-wise supply position",
    group: "Supplies",
    description:
      "For each centre and item: how much was sent, how much reached students, and what is still in hand.",
    filters: ["center"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "supplies-issued",
    label: "Supplies given to students",
    group: "Supplies",
    description: "Every issue in the period — student, item, quantity and who handed it over.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "supply-requests",
    label: "Supply requests",
    group: "Supplies",
    description:
      "All requests from centres — item, quantity, centre, status (pending / dispatched / rejected), and who handled them.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "exam-marks",
    label: "Marks sheet",
    group: "Tests",
    description:
      "Every student's marks for each test in the period — subject, maximum, obtained, percentage and grade.",
    filters: ["dates", "center", "class", "session"],
  },
  {
    key: "exam-summary",
    label: "Test summary",
    group: "Tests",
    description:
      "One row per test: how many were graded, the class average, highest and lowest, and how many passed.",
    filters: ["dates", "center", "class", "session"],
  },
  {
    key: "ptm-daily",
    label: "PTM day by day, centre by centre",
    group: "PTM",
    description:
      "One row per date and centre: meetings held, who came, how parents engaged, follow-ups "
      + "promised, and the concerns raised most that day.",
    filters: ["dates", "center"],
  },
  {
    key: "ptm-attendance",
    label: "PTM attendance — who came and who did not",
    group: "PTM",
    description:
      "Family by family, on every day parents were expected: whether they came, who came, how "
      + "it went, and for those who did not — the parents' names, a number to ring and when "
      + "the family was last sat down with.",
    filters: ["dates", "center", "class"],
  },
  {
    key: "mentor-daily",
    label: "Mentor day book",
    group: "PTM",
    description:
      "What each mentor did on each working day: meetings written up and which meeting dates "
      + "they covered, children referred to counselling, steps taken on referrals and centre "
      + "feedback left. Read by the day the work was entered, not the day of the meeting.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "ptm-concerns",
    label: "What parents raise",
    group: "PTM",
    description:
      "Every concern ticked in the period, counted by centre — and the commitments parents "
      + "made in return.",
    filters: ["dates", "center"],
  },
  {
    key: "ptm-summary",
    label: "PTM and follow-ups",
    group: "PTM",
    description:
      "Interactions in the period by centre and class, parent engagement, and follow-ups still open.",
    filters: ["dates", "center", "class", "session"],
  },
  {
    key: "teaching-plan-progress",
    label: "Teaching plan progress",
    group: "Teaching",
    description:
      "Each plan with its topics, how many are taught, whether it was submitted, and issues logged.",
    filters: ["center", "class", "session"],
  },
  {
    key: "timetable",
    label: "Timetable",
    group: "Teaching",
    description: "The full weekly grid as a list — class, day, period, subject and teacher.",
    filters: ["center", "class", "session"],
  },
  {
    key: "syllabus-progress",
    label: "Syllabus progress",
    group: "Teaching",
    description:
      "How far each centre has got through the syllabus, unit by unit: status, topics covered, "
      + "percentage done and the date completed. Filter by term to see where things stand mid-term.",
    filters: ["session", "center", "class", "term"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "audit-reports",
    label: "Filed audit reports",
    group: "Centre audits",
    description:
      "What the auditor filed against the visit form, day by day: how the centre was found, "
      + "its score, the roll and staff seen, the checks marked weak or poor, and the auditor's "
      + "own words. A centre gets its own reports; drafts never appear.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "auditor", "mentor", "teacher", "backup_teacher"],
  },
  {
    key: "audit-visits",
    label: "Centre audit visits",
    group: "Centre audits",
    description:
      "Every visit filed in the period: centre, auditor, kind of visit, how the centre was found, "
      + "its score, the roll seen on the day, and the suggestions raised.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "auditor"],
  },
  {
    key: "teacher-daily",
    label: "Teacher day book",
    group: "Attendance",
    description:
      "Each teacher's day: when they checked in and out, whether it was geofenced or entered "
      + "by hand, how many classes they marked, the children present and absent, and whether "
      + "they wrote the lesson up — with what was taught.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "center_manager"],
  },
  {
    key: "sports-daily",
    label: "Sports day book",
    group: "Sports",
    description:
      "What each sports teacher did on each working day: centres visited and whether the "
      + "report was filed, children seen, time at the centres, registers marked, tests set "
      + "and marked, and remarks written on children.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "auditor-daily",
    label: "Auditor day book",
    group: "Centre audits",
    description:
      "What each auditor did on each working day: visits filed and the centres they cover, "
      + "children counted, suggestions raised, replies written and claims verified.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "audit-suggestions",
    label: "Audit suggestions",
    group: "Centre audits",
    description:
      "What centres were asked to do: priority, when it was due, where it stands, how late it is, "
      + "and what the centre replied.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "auditor"],
  },
  {
    key: "audit-ratings",
    label: "Audit checklist scores",
    group: "Centre audits",
    description:
      "Every point of the checklist as it was scored, visit by visit — the detail behind a "
      + "centre's score, and where the same weakness keeps appearing.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin", "auditor"],
  },
  {
    key: "sports-visits",
    label: "Sports teacher visits",
    group: "Sports",
    description:
      "Every centre the sports teacher checked in at: arrival and departure, time spent, "
      + "and the report they submitted — sports played, how many children, what was done, "
      + "highlights and problems.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "sports-teacher-days",
    label: "Sports teacher — day by day",
    group: "Sports",
    description:
      "One line per sports teacher per day: how many centres, which ones, first arrival, "
      + "last departure, hours at centres, and any visit still without a report.",
    filters: ["dates"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "sports-players",
    label: "Children in sports",
    group: "Sports",
    description:
      "Every child on a sport's list: centre, sport, class, when they joined, how often they "
      + "turn up, and any talent the sports teacher has marked.",
    filters: ["center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "sports-attendance",
    label: "Sports attendance",
    group: "Sports",
    description:
      "For each child and sport, how many sessions in the period they were present and absent, "
      + "and their turnout.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "sports-marks",
    label: "Sports tests and marks",
    group: "Sports",
    description:
      "Every sports test in the period with each child's marks, percentage and the teacher's remark.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "sports-talent",
    label: "Sporting talent",
    group: "Sports",
    description:
      "The children marked as specially gifted: what their talent is, how far it could go, "
      + "their turnout and their best test result.",
    filters: ["center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-daily",
    label: "Computer day book",
    group: "Computer",
    description:
      "What each computer teacher did on each working day: centres visited, children seen, registers marked, tests set and marked, and remarks written on children.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-visits",
    label: "Computer teacher visits",
    group: "Computer",
    description:
      "Every centre the computer teacher checked in at: arrival and departure, time spent, and the report they submitted.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-teacher-days",
    label: "Computer teacher — day by day",
    group: "Computer",
    description:
      "One line per computer teacher per day: how many centres, which ones, first arrival, last departure, hours at centres, and any visit still without a report.",
    filters: ["dates"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-players",
    label: "Children in computer classes",
    group: "Computer",
    description:
      "Every child on a course list: centre, course, class, when they joined, how often they turn up, and any talent the computer teacher has marked.",
    filters: ["center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-attendance",
    label: "Computer attendance",
    group: "Computer",
    description:
      "For each child and course, how many sessions in the period they were present and absent, and their turnout.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-marks",
    label: "Computer tests and marks",
    group: "Computer",
    description:
      "Every computer test in the period with each child's marks, percentage and the teacher's remark.",
    filters: ["dates", "center"],
    roles: ["super_admin", "admin"],
  },
  {
    key: "computer-talent",
    label: "Computer talent",
    group: "Computer",
    description:
      "The children marked as specially gifted at computers: what their talent is, how far it could go, their turnout and their best test result.",
    filters: ["center"],
    roles: ["super_admin", "admin"],
  },
];

export const REPORT_GROUPS = [...new Set(REPORTS.map((r) => r.group))];

export function reportByKey(key: string) {
  return REPORTS.find((r) => r.key === key);
}
