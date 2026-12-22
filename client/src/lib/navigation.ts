import {
  Agreement01Icon,
  Briefcase01Icon,
  Building03Icon,
  Building06Icon,
  CheckListIcon,
  Coins01Icon,
  ContactBookIcon,
  DashboardSquare01Icon,
  Invoice01Icon,
  Invoice03Icon,
  KanbanIcon,
  Layout01Icon,
  Megaphone01Icon,
  Notification03Icon,
  PackageIcon,
  RepeatIcon,
  Settings01Icon,
  Target02Icon,
  Tag01Icon,
  UserAccountIcon,
  UserGroupIcon,
  UserMultiple02Icon,
  UserShield01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { can } from "@/lib/permissions";
import type { MeResponse, PermissionAction, PermissionModule } from "@/types";

type HugeIcon = typeof DashboardSquare01Icon;

type Requirement = { module: PermissionModule; action: PermissionAction };

export type NavTone = "blue" | "violet" | "teal" | "amber" | "rose" | "green";

/**
 * Classes per tone. `soft` is the idle icon box (tint), `solid` the active icon box, and `row` the active
 * row: the same tint as `soft` (also on hover and press) with the label as the tone colour mixed 70%
 * with the sidebar text colour (6:1 or more on the tint in both themes). Full literals so Tailwind finds them.
 */
export const NAV_TONE_CLASS: Record<
  NavTone,
  { soft: string; solid: string; row: string }
> = {
  blue: {
    soft: "bg-nav-blue/15 text-nav-blue",
    solid: "bg-nav-blue text-sidebar",
    row: "data-active:bg-nav-blue/15! data-active:hover:bg-nav-blue/15! data-active:active:bg-nav-blue/15! data-active:text-[color-mix(in_oklab,var(--nav-blue)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-blue)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-blue)_70%,var(--sidebar-foreground))]!",
  },
  violet: {
    soft: "bg-nav-violet/15 text-nav-violet",
    solid: "bg-nav-violet text-sidebar",
    row: "data-active:bg-nav-violet/15! data-active:hover:bg-nav-violet/15! data-active:active:bg-nav-violet/15! data-active:text-[color-mix(in_oklab,var(--nav-violet)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-violet)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-violet)_70%,var(--sidebar-foreground))]!",
  },
  teal: {
    soft: "bg-nav-teal/15 text-nav-teal",
    solid: "bg-nav-teal text-sidebar",
    row: "data-active:bg-nav-teal/15! data-active:hover:bg-nav-teal/15! data-active:active:bg-nav-teal/15! data-active:text-[color-mix(in_oklab,var(--nav-teal)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-teal)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-teal)_70%,var(--sidebar-foreground))]!",
  },
  amber: {
    soft: "bg-nav-amber/15 text-nav-amber",
    solid: "bg-nav-amber text-sidebar",
    row: "data-active:bg-nav-amber/15! data-active:hover:bg-nav-amber/15! data-active:active:bg-nav-amber/15! data-active:text-[color-mix(in_oklab,var(--nav-amber)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-amber)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-amber)_70%,var(--sidebar-foreground))]!",
  },
  rose: {
    soft: "bg-nav-rose/15 text-nav-rose",
    solid: "bg-nav-rose text-sidebar",
    row: "data-active:bg-nav-rose/15! data-active:hover:bg-nav-rose/15! data-active:active:bg-nav-rose/15! data-active:text-[color-mix(in_oklab,var(--nav-rose)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-rose)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-rose)_70%,var(--sidebar-foreground))]!",
  },
  green: {
    soft: "bg-nav-green/15 text-nav-green",
    solid: "bg-nav-green text-sidebar",
    row: "data-active:bg-nav-green/15! data-active:hover:bg-nav-green/15! data-active:active:bg-nav-green/15! data-active:text-[color-mix(in_oklab,var(--nav-green)_70%,var(--sidebar-foreground))]! data-active:hover:text-[color-mix(in_oklab,var(--nav-green)_70%,var(--sidebar-foreground))]! data-active:active:text-[color-mix(in_oklab,var(--nav-green)_70%,var(--sidebar-foreground))]!",
  },
};

export type NavItem = {
  label: string;
  href: string;
  icon: HugeIcon;
  /** Sidebar icon colour. Only the main navigation sets it; Settings tabs do not. */
  tone?: NavTone;
  /** `"superAdmin"` shows the item only to a Super Admin. UX only. */
  requires: Requirement | "superAdmin" | null;
  /** Shown as a slot in the mobile bottom nav (besides Menu). */
  mobilePrimary?: boolean;
};

export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Sub-pages of Settings. Each later feature appends its own when its page ships. */
export const SETTINGS_ITEMS: NavItem[] = [
  {
    label: "Users",
    href: "/settings/users",
    icon: UserMultiple02Icon,
    requires: { module: "USERS", action: "view" },
  },
  {
    label: "Teams",
    href: "/settings/teams",
    icon: UserGroupIcon,
    requires: { module: "USERS", action: "view" },
  },
  {
    label: "Lead sources",
    href: "/settings/lead-sources",
    icon: Megaphone01Icon,
    requires: { module: "LEADS", action: "configure" },
  },
  {
    label: "Tags",
    href: "/settings/tags",
    icon: Tag01Icon,
    requires: { module: "LEADS", action: "configure" },
  },
  {
    label: "Deal stages",
    href: "/settings/pipelines",
    icon: KanbanIcon,
    requires: { module: "DEALS", action: "configure" },
  },
  {
    label: "Services",
    href: "/settings/services",
    icon: Briefcase01Icon,
    requires: { module: "CATALOG", action: "view" },
  },
  {
    label: "Packages",
    href: "/settings/packages",
    icon: PackageIcon,
    requires: { module: "CATALOG", action: "view" },
  },
  {
    label: "Quotations",
    href: "/settings/quotations",
    icon: Invoice03Icon,
    requires: { module: "QUOTATIONS", action: "configure" },
  },
  {
    label: "Quotation templates",
    href: "/settings/quotation-templates",
    icon: Layout01Icon,
    requires: { module: "QUOTATIONS", action: "configure" },
  },
  {
    label: "Proformas",
    href: "/settings/proformas",
    icon: Invoice01Icon,
    requires: { module: "PROFORMAS", action: "configure" },
  },
  {
    label: "Company",
    href: "/settings/company",
    icon: Building06Icon,
    requires: { module: "SETTINGS", action: "configure" },
  },
  {
    label: "Currencies",
    href: "/settings/currencies",
    icon: Coins01Icon,
    requires: { module: "SETTINGS", action: "configure" },
  },
  {
    label: "Follow-ups",
    href: "/settings/follow-ups",
    icon: RepeatIcon,
    requires: { module: "SETTINGS", action: "configure" },
  },
  {
    label: "Reminders",
    href: "/settings/reminders",
    icon: Notification03Icon,
    requires: { module: "REMINDERS", action: "view" },
  },
  {
    label: "Roles",
    href: "/settings/roles",
    icon: UserShield01Icon,
    requires: "superAdmin",
  },
];

function allowed(me: MeResponse | undefined, item: NavItem): boolean {
  if (item.requires === null) return true;
  if (item.requires === "superAdmin") return me?.isSuperAdmin === true;
  return can(me, item.requires.module, item.requires.action);
}

export function visibleSettingsItems(me: MeResponse | undefined): NavItem[] {
  return SETTINGS_ITEMS.filter((item) => allowed(me, item));
}

/** Main navigation. The shell (feature 05) renders this. UX only. */
export const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: DashboardSquare01Icon,
    tone: "violet",
    requires: null,
    mobilePrimary: true,
  },
  {
    label: "Leads",
    href: "/leads",
    icon: Target02Icon,
    tone: "rose",
    requires: { module: "LEADS", action: "view" },
    mobilePrimary: true,
  },
  {
    label: "Companies",
    href: "/companies",
    icon: Building03Icon,
    tone: "blue",
    requires: { module: "ACCOUNTS", action: "view" },
  },
  {
    label: "Clients",
    href: "/clients",
    icon: UserAccountIcon,
    tone: "teal",
    requires: { module: "ACCOUNTS", action: "view" },
  },
  {
    label: "Contacts",
    href: "/contacts",
    icon: ContactBookIcon,
    tone: "teal",
    requires: { module: "CONTACTS", action: "view" },
  },
  {
    label: "Deals",
    href: "/deals",
    icon: Agreement01Icon,
    tone: "green",
    requires: { module: "DEALS", action: "view" },
    mobilePrimary: true,
  },
  {
    label: "Quotations",
    href: "/quotations",
    icon: Invoice03Icon,
    tone: "amber",
    requires: { module: "QUOTATIONS", action: "view" },
  },
  {
    label: "Proformas",
    href: "/proformas",
    icon: Invoice01Icon,
    tone: "rose",
    requires: { module: "PROFORMAS", action: "view" },
  },
  {
    label: "Billing",
    href: "/billing",
    icon: Wallet01Icon,
    tone: "green",
    requires: { module: "BILLING", action: "view" },
  },
  {
    label: "Follow-ups",
    href: "/follow-ups",
    icon: CheckListIcon,
    tone: "violet",
    requires: { module: "TASKS", action: "view" },
    mobilePrimary: true,
  },
  // Visible when any settings sub-page is visible; see visibleNavItems.
  {
    label: "Settings",
    href: "/settings",
    icon: Settings01Icon,
    tone: "amber",
    requires: null,
  },
];

export function visibleNavItems(me: MeResponse | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) =>
    item.href === "/settings"
      ? visibleSettingsItems(me).length > 0
      : allowed(me, item),
  );
}

export type PageMeta = { title: string };

/** Header title per route (longest matching prefix wins). One h1 lives in AppHeader. */
const PAGE_META: { href: string; meta: PageMeta }[] = [
  { href: "/dashboard", meta: { title: "Dashboard" } },
  { href: "/leads", meta: { title: "Leads" } },
  { href: "/companies", meta: { title: "Companies" } },
  { href: "/clients", meta: { title: "Clients" } },
  { href: "/contacts", meta: { title: "Contacts" } },
  { href: "/deals", meta: { title: "Deals" } },
  { href: "/quotations", meta: { title: "Quotations" } },
  { href: "/proformas", meta: { title: "Proformas" } },
  { href: "/billing", meta: { title: "Billing" } },
  { href: "/follow-ups", meta: { title: "Follow-ups" } },
  { href: "/profile", meta: { title: "Profile" } },
  { href: "/settings", meta: { title: "Settings" } },
  { href: "/settings/services", meta: { title: "Services" } },
  { href: "/settings/packages", meta: { title: "Packages" } },
  {
    href: "/settings/quotation-templates",
    meta: { title: "Quotation templates" },
  },
];

/** The editor of one template: `/settings/quotation-templates/<id>`. */
const TEMPLATE_EDITOR_PATH = /^\/settings\/quotation-templates\/[^/]+\/?$/;

export function getPageMeta(pathname: string): PageMeta {
  if (TEMPLATE_EDITOR_PATH.test(pathname)) return { title: "Edit template" };
  const hit = PAGE_META.filter((p) => isNavItemActive(pathname, p.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
  return hit?.meta ?? { title: "Vista CRM" };
}
