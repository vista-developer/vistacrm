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
  /** Labelled sidebar section. Ungrouped main items leave it out. */
  group?: NavGroup;
  /** `"superAdmin"` shows the item only to a Super Admin. UX only. */
  requires: Requirement | "superAdmin" | null;
  /** Shown as a slot in the mobile bottom nav (besides Menu). */
  mobilePrimary?: boolean;
};

export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export type SettingsItem = Pick<
  NavItem,
  "label" | "href" | "icon" | "requires"
> & {
  /** One line on the overview card. */
  description: string;
};

export type SettingsGroup = {
  key: "company" | "sales" | "catalog" | "automation" | "data";
  label: string;
  items: SettingsItem[];
};

/**
 * Settings pages, grouped as the `/settings` overview shows them. Each later feature adds its own
 * card when its page ships; its header title comes from here too.
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    key: "company",
    label: "Company & people",
    items: [
      {
        label: "Company profile",
        description: "Your firm's details, logo, bank details and VAT rate.",
        href: "/settings/company",
        icon: Building06Icon,
        requires: { module: "SETTINGS", action: "configure" },
      },
      {
        label: "Users",
        description: "The people who can sign in, with their roles and teams.",
        href: "/settings/users",
        icon: UserMultiple02Icon,
        requires: { module: "USERS", action: "view" },
      },
      {
        label: "Teams",
        description: "Your teams, with their managers and members.",
        href: "/settings/teams",
        icon: UserGroupIcon,
        requires: { module: "USERS", action: "view" },
      },
      {
        label: "Roles & permissions",
        description: "What each role can see and do.",
        href: "/settings/roles",
        icon: UserShield01Icon,
        requires: "superAdmin",
      },
    ],
  },
  {
    key: "sales",
    label: "Sales",
    items: [
      {
        label: "Lead sources",
        description: "Where leads come from, in the order staff see them.",
        href: "/settings/lead-sources",
        icon: Megaphone01Icon,
        requires: { module: "LEADS", action: "configure" },
      },
      {
        label: "Tags",
        description: "The labels staff can put on records.",
        href: "/settings/tags",
        icon: Tag01Icon,
        requires: { module: "LEADS", action: "configure" },
      },
      {
        label: "Deal stages",
        description:
          "The steps a deal goes through and the chance to win at each.",
        href: "/settings/pipelines",
        icon: KanbanIcon,
        requires: { module: "DEALS", action: "configure" },
      },
      {
        label: "Follow-ups",
        description: "The follow-ups planned automatically for new leads.",
        href: "/settings/follow-ups",
        icon: RepeatIcon,
        requires: { module: "SETTINGS", action: "configure" },
      },
    ],
  },
  {
    key: "catalog",
    label: "Catalog & billing",
    items: [
      {
        label: "Services",
        description: "The services you sell and their prices.",
        href: "/settings/services",
        icon: Briefcase01Icon,
        requires: { module: "CATALOG", action: "view" },
      },
      {
        label: "Packages",
        description: "Services sold together, and their prices.",
        href: "/settings/packages",
        icon: PackageIcon,
        requires: { module: "CATALOG", action: "view" },
      },
      {
        label: "Currencies",
        description: "The currencies you use, and the default one.",
        href: "/settings/currencies",
        icon: Coins01Icon,
        requires: { module: "SETTINGS", action: "configure" },
      },
      {
        label: "Quotations",
        description: "Numbering, validity and the standard email.",
        href: "/settings/quotations",
        icon: Invoice03Icon,
        requires: { module: "QUOTATIONS", action: "configure" },
      },
      {
        label: "Quotation templates",
        description: "The look and wording of your quotations.",
        href: "/settings/quotation-templates",
        icon: Layout01Icon,
        requires: { module: "QUOTATIONS", action: "configure" },
      },
      {
        label: "Proformas",
        description:
          "Numbering, time to pay, the standard email and later periods.",
        href: "/settings/proformas",
        icon: Invoice01Icon,
        requires: { module: "PROFORMAS", action: "configure" },
      },
    ],
  },
  {
    key: "automation",
    label: "Automation & integrations",
    items: [
      {
        label: "Reminders",
        description: "Who is reminded, about what, when and how.",
        href: "/settings/reminders",
        icon: Notification03Icon,
        requires: { module: "REMINDERS", action: "view" },
      },
      {
        label: "Integrations",
        description:
          "Connections to other services, such as Facebook lead ads.",
        href: "/settings/integrations",
        icon: PlugSocketIcon,
        requires: { module: "INTEGRATIONS", action: "view" },
      },
    ],
  },
  {
    key: "data",
    label: "Data & security",
    items: [
      {
        label: "Imports",
        description:
          "Files imported into leads, companies and contacts, and their results.",
        href: "/settings/imports",
        icon: FileImportIcon,
        requires: { module: "IMPORTS", action: "view" },
      },
      {
        label: "Audit log",
        description: "Who changed what, and when.",
        href: "/settings/audit-log",
        icon: FileSearchIcon,
        requires: { module: "AUDIT_LOG", action: "view" },
      },
    ],
  },
];

function allowed(
  me: MeResponse | undefined,
  item: Pick<NavItem, "requires">,
): boolean {
  if (item.requires === null) return true;
  if (item.requires === "superAdmin") return me?.isSuperAdmin === true;
  return can(me, item.requires.module, item.requires.action);
}

/** Groups with only the items this person may open; empty groups are left out. */
export function visibleSettingsGroups(
  me: MeResponse | undefined,
): SettingsGroup[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => allowed(me, item)),
  })).filter((group) => group.items.length > 0);
}

/** Where a settings page's back link goes, or null for no link. */
export function settingsBackTarget(
  me: MeResponse | undefined,
  pathname: string,
): { href: string; label: string } | null {
  const groups = visibleSettingsGroups(me);
  const isSettingsPage = SETTINGS_GROUPS.some((group) =>
    group.items.some((item) => item.href === pathname),
  );
  // Without a visible card the overview would only be a second "no access" page.
  if (isSettingsPage) {
    return groups.length > 0 ? { href: "/settings", label: "settings" } : null;
  }
  if (pathname === "/settings/integrations/meta") {
    const canOpenIntegrations = groups.some((group) =>
      group.items.some((item) => item.href === "/settings/integrations"),
    );
    return canOpenIntegrations
      ? { href: "/settings/integrations", label: "integrations" }
      : null;
  }
  return null;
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
  // Visible when any settings card is visible; see visibleNavItems.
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
      ? visibleSettingsGroups(me).length > 0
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
  // One entry per settings card: the header names the page with the card's label.
  ...SETTINGS_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      href: item.href,
      meta: { title: item.label },
    })),
  ),
  {
    href: "/settings/integrations/meta",
    meta: { title: "Meta lead ads" },
  },
  {
    href: "/settings/integrations/meta/callback",
    meta: { title: "Connecting to Facebook" },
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
