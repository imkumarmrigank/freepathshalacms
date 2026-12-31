"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  IconGrid, IconUsers, IconChat, IconCal, IconChart, IconClock, IconAward,
  IconBuilding, IconLayers, IconCheck, IconBook, IconBox, IconChevron, IconReport, IconClipboard, IconFlag,
  IconBall, IconMonitor,
} from "./icons";
import {
  can, canAdmitStudents, readsAllAuditReports, type Feature, type Role,
} from "@/lib/roles";
import { useT } from "./LocaleProvider";

type Icon = (p: { className?: string }) => ReactNode;

type Gate = {
  /** Only these roles see it; omitted means every role that clears `feature`. */
  roles?: Role[];
  feature?: Feature;
  /** For the handful of cases a named gate answers better than a role list. */
  when?: (role: Role) => boolean;
};

type Leaf = Gate & { href: string; label: string; icon?: Icon };
type Group = Gate & { label: string; icon: Icon; children: Node[] };
type Node = Leaf | Group;

export const isGroup = (n: Node): n is Group => "children" in n;

export { MENU };
export type { Node, Leaf, Group };

/**
 * The menu, as a tree. Grouping is by what somebody is trying to do, not by
 * which table the page reads — "mark the register" and "see who checked in"
 * belong together even though one is a student and one is staff.
 *
 * Depth is only worth paying for where it buys something: Administration holds
 * nine items and earns a third level, everything else stops at two.
 */
const MENU: Node[] = [
  { href: "/dashboard", label: "Dashboard", icon: IconGrid },
  { href: "/centre-today", label: "Centre today", icon: IconGrid,
    roles: ["super_admin", "admin"] },
  // a mentor records parent meetings all day: one tap from anywhere
  { href: "/ptm/meetings", label: "Record PTM", icon: IconUsers, roles: ["mentor"] },

  {
    label: "Students", icon: IconUsers, children: [
      { href: "/students", label: "All students", feature: "students" },
      { href: "/students/new", label: "New admission", when: canAdmitStudents },
      { href: "/manage/transfers", label: "Transfer students", roles: ["super_admin", "admin"] },
      { href: "/manage/recovered", label: "Recovered students", roles: ["super_admin", "admin"] },
      { href: "/manage/suspended", label: "Suspended students", roles: ["super_admin", "admin"] },
      { href: "/manage/inactive", label: "Inactive students", roles: ["super_admin", "admin"] },
      { href: "/manage/passed-out", label: "Passed out students", roles: ["super_admin", "admin"] },
      { href: "/progress-reports", label: "Progress reports", feature: "progressReports" },
      {
        label: "Promotions", icon: IconAward, children: [
          { href: "/promotion", label: "Promote my class", roles: ["teacher", "backup_teacher", "center_manager", "admin", "super_admin"] },
          { href: "/promotion/requests", label: "Promotion requests", roles: ["center_manager", "admin", "super_admin"] },
          { href: "/manage/promotions", label: "Run promotion", roles: ["super_admin"] },
          { href: "/manage/promotions/summary", label: "Summary", roles: ["super_admin"] },
          { href: "/manage/promotions/log", label: "Promotion log", roles: ["super_admin", "admin"] },
        ],
      },
    ],
  },

  {
    label: "Attendance", icon: IconCheck, children: [
      { href: "/attendance/dashboard", label: "Attendance dashboard", feature: "attendance" },
      { href: "/attendance", label: "Student register", feature: "attendance" },
      { href: "/my-attendance", label: "My check-in", feature: "ownCheckIn" },
      { href: "/leave", label: "My leave", feature: "leave" },
      { href: "/manage/staff-attendance", label: "Staff attendance",
        roles: ["super_admin", "admin", "center_manager"] },
      { href: "/manage/leave", label: "Leave requests", feature: "leaveApprovals" },
    ],
  },

  {
    label: "Teaching", icon: IconBook, children: [
      { href: "/timetable", label: "Timetable", feature: "timetable" },
      { href: "/syllabus", label: "Syllabus", feature: "syllabus" },
      { href: "/syllabus/progress", label: "Syllabus progress", roles: ["super_admin", "admin"] },
      { href: "/teaching-plans", label: "Teaching plans", feature: "teachingPlans" },
      { href: "/exams", label: "Tests & marks", feature: "exams" },
      { href: "/my-day", label: "My day book",
        roles: ["teacher", "backup_teacher", "center_manager"] },
      { href: "/manage/teacher-day", label: "Teacher day book",
        roles: ["super_admin", "admin", "center_manager"] },
      { href: "/teacher-remarks", label: "Teacher remarks", feature: "teacherRemarks" },
    ],
  },

  {
    label: "Parents & support", icon: IconChat, children: [
      { href: "/ptm/dashboard", label: "PTM dashboard", feature: "ptm" },
      { href: "/ptm", label: "PTM interactions", feature: "ptm" },
      { href: "/ptm/daily", label: "Mentor day book",
        roles: ["super_admin", "admin", "center_manager"] },
      { href: "/follow-ups", label: "Follow-ups", feature: "followUps" },
      { href: "/counselling", label: "Counselling", feature: "counselling" },
      { href: "/counselling/flagged", label: "Flagged students", feature: "counselling" },
      { href: "/centre-feedback", label: "Centre feedback",
        roles: ["mentor", "admin", "super_admin", "center_manager"] },
    ],
  },

  {
    label: "Centre audits", icon: IconClipboard, feature: "auditReports", children: [
      { href: "/audits/dashboard", label: "Auditor dashboard",
        roles: ["super_admin", "admin"] },
      { href: "/audits/reports", label: "Audit reports",
        when: (role) => readsAllAuditReports(role) || can(role, "auditReports") },
      { href: "/audits", label: "Visits & standing", feature: "auditReports" },
      { href: "/audits/daily", label: "Auditor day book",
        roles: ["super_admin", "admin"] },
      { href: "/audits/suggestions", label: "Suggestions", icon: IconFlag,
        feature: "auditReports" },
      { href: "/audits/board", label: "Best centre", feature: "auditReports" },
      { href: "/manage/audit-criteria", label: "What is checked",
        roles: ["super_admin"] },
    ],
  },

  {
    label: "Sports", icon: IconBall, feature: "sports", children: [
      { href: "/sports/reports", label: "Sports reports",
        roles: ["super_admin", "admin"] },
      { href: "/sports/daily", label: "Sports day book",
        roles: ["super_admin", "admin"] },
      { href: "/sports/dashboard", label: "Sports dashboard", roles: ["super_admin", "admin"] },
      { href: "/sports", label: "Sports by centre", feature: "sports" },
    ],
  },

  {
    label: "Computer", icon: IconMonitor, feature: "computer", children: [
      { href: "/computer/reports", label: "Computer reports",
        roles: ["super_admin", "admin"] },
      { href: "/computer/daily", label: "Computer day book",
        roles: ["super_admin", "admin"] },
      { href: "/computer/dashboard", label: "Computer dashboard", roles: ["super_admin", "admin"] },
      { href: "/computer", label: "Computer by centre", feature: "computer" },
    ],
  },

  { href: "/calendar", label: "Calendar", icon: IconCal, feature: "calendar" },
  {
    label: "Supplies", icon: IconBox, children: [
      { href: "/supplies", label: "Stock overview", feature: "supplies" },
      { href: "/supplies/requests", label: "Supply requests",
        roles: ["super_admin", "admin", "center_manager", "teacher", "backup_teacher",
                "sports_teacher", "computer_teacher", "misc_teacher", "store_manager"] },
      { href: "/supplies/distribute", label: "Distribute to students",
        roles: ["super_admin", "admin"] },
    ],
  },

  {
    label: "Insights", icon: IconChart, children: [
      { href: "/statistics", label: "Statistics", feature: "statistics" },
      { href: "/statistics/trends", label: "Trends", feature: "statistics" },
      { href: "/reports", label: "Reports", feature: "reports" },
      { href: "/data", label: "Data explorer", roles: ["super_admin"] },
    ],
  },

  {
    label: "Administration", icon: IconBuilding, children: [
      {
        label: "People", icon: IconUsers, children: [
          { href: "/manage/staff", label: "Staff", feature: "staff" },
          { href: "/manage/allocations", label: "Class allocation",
            roles: ["super_admin", "admin", "center_manager"] },
          { href: "/manage/coverage", label: "Backup cover", feature: "coverage" },
        ],
      },
      {
        label: "Setup", icon: IconLayers, children: [
          { href: "/manage/centers", label: "Centres", feature: "centres" },
          { href: "/manage/classes", label: "Classes", roles: ["super_admin", "admin"] },
          { href: "/manage/sessions", label: "Sessions", roles: ["super_admin", "admin"] },
          { href: "/manage/terms", label: "Term dates", roles: ["super_admin", "admin"] },
          { href: "/manage/working-days", label: "Working days", roles: ["super_admin", "admin"] },
          { href: "/manage/holidays", label: "Holidays",
            roles: ["super_admin", "admin", "mentor"] },
          { href: "/manage/syllabus", label: "Syllabus", roles: ["super_admin", "admin"] },
          { href: "/manage/subject-marks", label: "Subjects and marks", roles: ["super_admin", "admin"] },
          { href: "/manage/manual", label: "Training manuals", roles: ["super_admin", "admin"] },
          { href: "/manage/menu-access", label: "Menu access", roles: ["super_admin"] },
        ],
      },
    ],
  },

  {
    label: "Staff training", icon: IconAward, children: [
      { href: "/manage/tests/dashboard", label: "Training dashboard",
        roles: ["super_admin", "admin"] },
      { href: "/my-test", label: "My test",
        roles: ["teacher", "backup_teacher", "mentor", "sports_teacher",
                "computer_teacher", "misc_teacher", "center_manager"] },
      { href: "/manage/tests", label: "Question bank", roles: ["super_admin", "admin"] },
      { href: "/manage/tests/results", label: "Test results", roles: ["super_admin", "admin"] },
    ],
  },

  // last in the list on purpose: reached when something is unclear, not daily
  { href: "/manual", label: "Training Manual", icon: IconBook },
];

/**
 * What sits in the dock at the foot of a phone screen: the four things that
 * role opens every day, with everything else a tap away behind "More". Chosen
 * per role rather than taking the first four of the menu, because a teacher's
 * day and an administrator's have almost nothing in common.
 */
const DOCK: Record<Role, { href: string; label: string; icon: Icon }[]> = {
  teacher: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/attendance", label: "Register", icon: IconCheck },
    { href: "/supplies/requests", label: "Supply req.", icon: IconBox },
    { href: "/calendar", label: "Calendar", icon: IconCal },
  ],
  backup_teacher: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/attendance", label: "Register", icon: IconCheck },
    { href: "/my-attendance", label: "Check in", icon: IconClock },
    { href: "/calendar", label: "Calendar", icon: IconCal },
  ],
  center_manager: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/attendance", label: "Register", icon: IconCheck },
    { href: "/students", label: "Students", icon: IconUsers },
    { href: "/supplies", label: "Supplies", icon: IconBox },
  ],
  mentor: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/counselling", label: "Referrals", icon: IconAward },
    { href: "/ptm/meetings", label: "Record PTM", icon: IconUsers },
    { href: "/follow-ups", label: "Follow-ups", icon: IconClock },
  ],
  admin: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/students", label: "Students", icon: IconUsers },
    { href: "/reports", label: "Reports", icon: IconReport },
    { href: "/statistics", label: "Insights", icon: IconChart },
  ],
  // an auditor's day is one screen: the visits they owe, and the centre in
  // front of them
  auditor: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/audits", label: "Visits", icon: IconClipboard },
    { href: "/audits/suggestions", label: "Actions", icon: IconFlag },
    { href: "/calendar", label: "Calendar", icon: IconCal },
  ],
  super_admin: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/students", label: "Students", icon: IconUsers },
    { href: "/reports", label: "Reports", icon: IconReport },
    { href: "/statistics", label: "Insights", icon: IconChart },
  ],
  // a sports teacher's day starts at whichever centre they are standing in
  sports_teacher: [
    { href: "/sports", label: "Sports", icon: IconBall },
    { href: "/calendar", label: "Calendar", icon: IconCal },
    { href: "/messages", label: "Messages", icon: IconChat },
  ],
  computer_teacher: [
    { href: "/computer", label: "Computer", icon: IconMonitor },
    { href: "/calendar", label: "Calendar", icon: IconCal },
    { href: "/messages", label: "Messages", icon: IconChat },
  ],
  misc_teacher: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/attendance", label: "Register", icon: IconCheck },
    { href: "/students", label: "Students", icon: IconUsers },
    { href: "/calendar", label: "Calendar", icon: IconCal },
  ],
  store_manager: [
    { href: "/dashboard", label: "Home", icon: IconGrid },
    { href: "/supplies/requests", label: "Supply req.", icon: IconBox },
    { href: "/supplies", label: "Supplies", icon: IconBox },
  ],
  rider: [
    { href: "/my-attendance", label: "Check in", icon: IconClock },
  ],
};

/** Only the entries this role can actually reach. */
export function dockFor(role: Role) {
  const none = new Set<string>();
  const reachable = new Set(
    MENU.filter((n) => visible(n, role, none)).flatMap(leaves)
      .filter((l) => visible(l, role, none)).map((l) => l.href),
  );
  return DOCK[role].filter((d) => reachable.has(d.href));
}

/* ------------------------------------------------------------------ helpers */

function allowed(n: Node, role: Role, granted: Set<string>): boolean {
  // Explicitly granted items bypass all role gates
  if (!isGroup(n) && granted.has(n.href)) return true;
  if (n.roles && !n.roles.includes(role)) return false;
  if (n.feature && !can(role, n.feature)) return false;
  if (n.when && !n.when(role)) return false;
  return true;
}

/** A group is only worth showing if something inside it is. */
function visible(n: Node, role: Role, granted: Set<string>): boolean {
  // a page switched on for this role keeps its section in view
  const holdsGrant = isGroup(n) && leaves(n).some((l) => granted.has(l.href));
  if (!holdsGrant && !allowed(n, role, granted)) return false;
  return isGroup(n) ? n.children.some((c) => visible(c, role, granted)) : true;
}


function leaves(n: Node): Leaf[] {
  return isGroup(n) ? n.children.flatMap(leaves) : [n];
}

/**
 * Which link the current path belongs to. The longest matching href wins, so
 * /students/new lights up "New admission" rather than "All students".
 */
function activeHref(path: string, role: Role, granted: Set<string>): string | null {
  const all = MENU.filter((n) => visible(n, role, granted)).flatMap(leaves)
    .filter((l) => visible(l, role, granted));
  let best: string | null = null;
  for (const l of all) {
    if (path === l.href || path.startsWith(l.href + "/")) {
      if (!best || l.href.length > best.length) best = l.href;
    }
  }
  return best;
}

function contains(n: Node, href: string): boolean {
  return isGroup(n) ? n.children.some((c) => contains(c, href)) : n.href === href;
}

/* -------------------------------------------------------------- the vertical */

function Row({ node, role, active, depth, granted }: {
  node: Node; role: Role; active: string | null; depth: number; granted: Set<string>;
}) {
  const t = useT();
  const holdsActive = active !== null && contains(node, active);
  const [open, setOpen] = useState(holdsActive);
  // A group opens itself when the page moves inside it, and otherwise stays
  // wherever the reader left it. Adjusting state during render is React's own
  // answer to "a prop changed and this state derives from it".
  const [wasActive, setWasActive] = useState(holdsActive);
  if (holdsActive !== wasActive) {
    setWasActive(holdsActive);
    setOpen(holdsActive);
  }
  const expanded = open;

  if (!isGroup(node)) {
    const Icon = node.icon;
    return (
      <Link href={node.href} className="nav-item" data-active={active === node.href}
        style={depth ? { paddingLeft: `${0.75 + depth * 0.9}rem` } : undefined}>
        {Icon ? <Icon className="h-[18px] w-[18px] flex-none" /> : <span className="nav-dot" />}
        <span className="truncate">{t(node.label)}</span>
      </Link>
    );
  }

  const Icon = node.icon;
  return (
    <div>
      <button type="button" className="nav-item w-full" data-open={expanded}
        aria-expanded={expanded}
        style={depth ? { paddingLeft: `${0.75 + depth * 0.9}rem` } : undefined}
        onClick={() => setOpen(!expanded)}>
        <Icon className="h-[18px] w-[18px] flex-none" />
        <span className="flex-1 truncate text-left">{t(node.label)}</span>
        <IconChevron className={`h-[14px] w-[14px] flex-none transition-transform ${
          expanded ? "rotate-90" : ""}`} />
      </button>
      {expanded && (
        <div className="mt-0.5 space-y-0.5 border-l border-[var(--border)] pl-1"
          style={{ marginLeft: "0.9rem" }}>
          {node.children.filter((c) => visible(c, role, granted)).map((c) => (
            <Row key={isGroup(c) ? c.label : c.href} node={c} role={role}
              active={active} depth={0} granted={granted} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ the horizontal */

/**
 * On a phone the tree becomes two rows: the sections, then the pages inside
 * whichever section you are in. Tapping a section switches the second row.
 */
function Horizontal({ role, active, menu = MENU, granted }: { role: Role; active: string | null; menu?: Node[]; granted: Set<string> }) {
  const t = useT();
  const top = menu.filter((n) => visible(n, role, granted));
  const current = top.find((n) => active !== null && contains(n, active));
  const [picked, setPicked] = useState<string | null>(null);
  const shownLabel = picked ?? (current && isGroup(current) ? current.label : null);
  const shown = top.find((n) => isGroup(n) && n.label === shownLabel) as Group | undefined;

  return (
    <div className="px-3 py-2">
      <nav className="flex gap-1">
        {top.map((n) => {
          if (!isGroup(n)) {
            const LeafIcon = n.icon;
            return (
              <Link key={n.href} href={n.href} className="nav-item whitespace-nowrap"
                data-active={active === n.href} onClick={() => setPicked(null)}>
                {LeafIcon && <LeafIcon className="h-[18px] w-[18px] flex-none" />}
                <span>{t(n.label)}</span>
              </Link>
            );
          }
          const GroupIcon = n.icon;
          const on = n.label === shownLabel;
          return (
            <button key={n.label} type="button"
              className="nav-item whitespace-nowrap" data-open={on}
              aria-expanded={on}
              onClick={() => setPicked(on ? null : n.label)}>
              <GroupIcon className="h-[18px] w-[18px] flex-none" />
              <span>{t(n.label)}</span>
              <IconChevron className={`h-[13px] w-[13px] flex-none transition-transform ${
                on ? "rotate-90" : ""}`} />
            </button>
          );
        })}
      </nav>

      {shown && (
        <nav className="mt-1 flex gap-1 border-t border-[var(--border)] pt-1.5">
          {shown.children.filter((c) => visible(c, role, granted)).flatMap(leaves)
            .filter((l) => visible(l, role, granted))
            .map((l) => (
              <Link key={l.href} href={l.href} className="nav-item nav-item-sm whitespace-nowrap"
                data-active={active === l.href}>
                {t(l.label)}
              </Link>
            ))}
        </nav>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- export */

/** Remove nodes whose href (or any descendant href) is in the hidden set. */
function applyOverrides(nodes: Node[], hidden: Set<string>): Node[] {
  if (hidden.size === 0) return nodes;
  const out: Node[] = [];
  for (const n of nodes) {
    if (!isGroup(n)) {
      if (!hidden.has(n.href)) out.push(n);
    } else {
      const children = applyOverrides(n.children, hidden);
      if (children.length > 0) out.push({ ...n, children });
    }
  }
  return out;
}

export default function Sidebar({ role, horizontal = false, hiddenHrefs = [], grantedHrefs = [] }:
  { role: Role; horizontal?: boolean; hiddenHrefs?: string[]; grantedHrefs?: string[] }) {
  const path = usePathname();
  const granted = new Set(grantedHrefs);
  const active = activeHref(path, role, granted);
  const hidden = new Set(hiddenHrefs);
  const menu = applyOverrides(MENU, hidden);

  if (horizontal) return <Horizontal role={role} active={active} menu={menu} granted={granted} />;

  return (
    <nav className="flex flex-col gap-0.5 px-3 pb-6">
      {menu.filter((n) => visible(n, role, granted)).map((n) => (
        <Row key={isGroup(n) ? n.label : n.href} node={n} role={role}
          active={active} depth={0} granted={granted} />
      ))}
    </nav>
  );
}
