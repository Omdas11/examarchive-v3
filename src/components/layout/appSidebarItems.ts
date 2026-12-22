export interface AppSidebarItem {
  label: string;
  icon: string; // Material Symbols name
  href: string;
  badge?: number;
  /** Short text tag shown as a pill next to the label (e.g. "Experimental"). */
  tag?: string;
  /** Roles that may see this item. Omit to show to all roles. */
  roles?: string[];
  /**
   * Also show to assigned md verifiers (students listed in
   * `md_verifiers`), even when their role is not in `roles`.
   */
  showForMdVerifier?: boolean;
}

/**
 * Sidebar visibility rule, shared with the Sidebar component so it can be
 * unit-tested: a role match wins, and an assigned md verifier also sees
 * items flagged `showForMdVerifier` (the friend is a student, so a
 * moderator/founder-only `roles` list alone would hide it from him).
 */
export function isSidebarItemVisible(
  item: Pick<AppSidebarItem, "roles" | "showForMdVerifier">,
  userRole: string,
  isMdVerifier: boolean,
): boolean {
  if (!item.roles || item.roles.includes(userRole)) return true;
  return Boolean(item.showForMdVerifier) && isMdVerifier;
}

const ALL_AUTHENTICATED_ROLES = [
  "student",
  "contributor",
  "specialist",
  "subject_admin",
  "moderator",
  "founder",
];

export const APP_SIDEBAR_ITEMS: AppSidebarItem[] = [
  // ── Main ──────────────────────────────────────────────
  {
    label: "Home",
    icon: "home",
    href: "/",
  },
  {
    label: "Dashboard",
    icon: "dashboard",
    href: "/dashboard",
  },
  {
    label: "Browse",
    icon: "library_books",
    href: "/browse",
  },
  {
    label: "Study Guides",
    icon: "auto_stories",
    href: "/guides",
  },
  {
    label: "Exam Timetable",
    icon: "calendar_month",
    href: "/exam-timetable",
  },
  {
    label: "Notices",
    icon: "campaign",
    href: "/notices",
  },
  {
    label: "Doubts",
    icon: "forum",
    href: "/doubts",
  },
  {
    label: "Fellowships",
    icon: "workspace_premium",
    href: "/fellowships",
  },
  {
    label: "Submit a Paper",
    icon: "upload",
    href: "/submit-paper",
  },
  {
    label: "Syllabi",
    icon: "menu_book",
    href: "/syllabus",
  },
  {
    label: "Notes",
    icon: "notes",
    href: "/notes",
  },
  {
    label: "External syllabus archive",
    icon: "import_contacts",
    href: "https://syllabus.examarchive.dev",
  },
  {
    label: "Study Resources",
    icon: "school",
    href: "/study-resources",
  },
  {
    label: "Shop",
    icon: "shopping_cart",
    href: "/shop",
  },
  {
    label: "Leaderboard",
    icon: "leaderboard",
    href: "/leaderboard",
  },
  // ── Info ──────────────────────────────────────────────
  {
    label: "About",
    icon: "info",
    href: "/about",
  },
  {
    label: "Get help",
    icon: "help",
    href: "/support",
  },
  {
    label: "Support ExamArchive",
    icon: "volunteer_activism",
    href: "/maintenance-cost",
  },
  {
    label: "Colleges",
    icon: "domain",
    href: "/colleges",
  },
  {
    label: "Schools and Departments",
    icon: "account_balance",
    href: "/schools-and-departments",
  },
  // ── Account ───────────────────────────────────────────
  {
    label: "My Profile",
    icon: "person",
    href: "/profile",
  },
  {
    label: "Settings",
    icon: "settings",
    href: "/settings",
  },
  // ── Admin (moderator/founder only) ──────────
  {
    label: "Admin Panel",
    icon: "admin_panel_settings",
    href: "/admin",
    roles: ["moderator", "founder"],
  },
  {
    label: "Stats",
    icon: "monitoring",
    href: "/stats",
    roles: ALL_AUTHENTICATED_ROLES,
  },
  {
    label: "Manage Users",
    icon: "group",
    href: "/admin/users",
    roles: ["moderator", "founder"],
  },
  {
    label: "Reconstructed Papers",
    icon: "fact_check",
    href: "/admin/reconstructed-papers",
    roles: ["moderator", "founder"],
  },
  // ── Founder only ──────────────────────────────────────
  {
    label: "DevTool",
    icon: "construction",
    href: "/devtool",
    roles: ["founder"],
  },
];
