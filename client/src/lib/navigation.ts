import {
  Agreement01Icon,
  Analytics01Icon,
  Briefcase01Icon,
  Building03Icon,
  Building06Icon,
  CheckListIcon,
  Coins01Icon,
  ContactBookIcon,
  DashboardSquare01Icon,
  FileImportIcon,
  FileSearchIcon,
  Invoice01Icon,
  Invoice03Icon,
  KanbanIcon,
  Layout01Icon,
  Megaphone01Icon,
  Notification03Icon,
  PackageIcon,
  PlugSocketIcon,
  RepeatIcon,
  Settings01Icon,
  Target02Icon,
  Tag01Icon,
  TaskDone01Icon,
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

/** Section of the main navigation. Items without a group sit outside any labelled section. */
export type NavGroup = "sales" | "documents" | "clients";

export const NAV_GROUP_LABEL: Record<NavGroup, string> = {
  sales: "Sales",
  documents: "Documents",
  clients: "Clients",
};

export type NavItem = {
  label: string;
  href: string;
  icon: HugeIcon;
  /** Labelled sidebar section. Settings tabs and ungrouped main items leave it out. */
  group?: NavGroup;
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
    label: "Imports",
    href: "/settings/imports",
    icon: FileImportIcon,
    requires: { module: "IMPORTS", action: "view" },
  },
  {
    label: "Integrations",
    href: "/settings/integrations",
    icon: PlugSocketIcon,
    requires: { module: "INTEGRATIONS", action: "view" },
  },
  {
    label: "Audit log",
    href: "/settings/audit-log",
    icon: FileSearchIcon,
    requires: { module: "AUDIT_LOG", action: "view" },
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
    requires: null,
    mobilePrimary: true,
  },
  {
    label: "Leads",
    href: "/leads",
    icon: Target02Icon,
    group: "sales",
    requires: { module: "LEADS", action: "view" },
    mobilePrimary: true,
  },
  {
    label: "Deals",
    href: "/deals",
    icon: Agreement01Icon,
    group: "sales",
    requires: { module: "DEALS", action: "view" },
    mobilePrimary: true,
  },
  {
    label: "Companies",
    href: "/companies",
    icon: Building03Icon,
    group: "sales",
    requires: { module: "ACCOUNTS", action: "view" },
  },
  {
    label: "Contacts",
    href: "/contacts",
    icon: ContactBookIcon,
    group: "sales",
    requires: { module: "CONTACTS", action: "view" },
  },

  {
    label: "Quotations",
    href: "/quotations",
    icon: Invoice03Icon,
    group: "documents",
    requires: { module: "QUOTATIONS", action: "view" },
  },
  {
    label: "Proformas",
    href: "/proformas",
    icon: Invoice01Icon,
    group: "documents",
    requires: { module: "PROFORMAS", action: "view" },
  },
  {
    label: "Clients",
    href: "/clients",
    icon: UserAccountIcon,
    group: "clients",
    requires: { module: "ACCOUNTS", action: "view" },
  },
  {
    label: "Billing",
    href: "/billing",
    icon: Wallet01Icon,
    group: "clients",
    requires: { module: "BILLING", action: "view" },
  },
  {
    label: "Services",
    href: "/services",
    icon: TaskDone01Icon,
    group: "clients",
    requires: { module: "CLIENT_SERVICES", action: "view" },
  },
  {
    label: "Follow-ups",
    href: "/follow-ups",
    icon: CheckListIcon,
    requires: { module: "TASKS", action: "view" },
    mobilePrimary: true,
  },
  // Not a bottom-nav slot: on phones it sits in the Menu drawer.
  {
    label: "Reports",
    href: "/reports",
    icon: Analytics01Icon,
    requires: { module: "REPORTS", action: "view" },
  },
  // Visible when any settings sub-page is visible; see visibleNavItems.
  {
    label: "Settings",
    href: "/settings",
    icon: Settings01Icon,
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
  { href: "/billing/payments", meta: { title: "Payments received" } },
  { href: "/billing/tax-invoices", meta: { title: "Tax invoices" } },
  { href: "/services", meta: { title: "Services" } },
  { href: "/follow-ups", meta: { title: "Follow-ups" } },
  { href: "/reports", meta: { title: "Reports" } },
  { href: "/profile", meta: { title: "Profile" } },
  { href: "/settings", meta: { title: "Settings" } },
  { href: "/settings/imports", meta: { title: "Imports" } },
  { href: "/settings/audit-log", meta: { title: "Audit log" } },
  { href: "/settings/integrations", meta: { title: "Integrations" } },
  {
    href: "/settings/integrations/meta",
    meta: { title: "Meta lead ads" },
  },
  {
    href: "/settings/integrations/meta/callback",
    meta: { title: "Connecting to Facebook" },
  },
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
