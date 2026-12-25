import type {
  PermissionAction,
  PermissionModule,
  PermissionScope,
  RolePermissionEntry,
} from "@/types";

export type ModuleGroup =
  | "Sales"
  | "Finance"
  | "Delivery"
  | "Work"
  | "Administration";

/** Roles & permissions are Super Admin only, so ROLES is never shown in the matrix. */
export const MATRIX_HIDDEN_MODULES: PermissionModule[] = ["ROLES"];

export const MODULE_GROUPS: ModuleGroup[] = [
  "Sales",
  "Finance",
  "Delivery",
  "Work",
  "Administration",
];

type ModuleMeta = { label: string; description: string; group: ModuleGroup };

/** Typed as a full Record so a new PermissionModule fails typecheck until labelled. */
export const PERMISSION_MODULE_META: Record<PermissionModule, ModuleMeta> = {
  LEADS: { label: "Leads", description: "Prospects before they become companies", group: "Sales" },
  CONTACTS: { label: "Contacts", description: "People at companies", group: "Sales" },
  ACCOUNTS: {
    label: "Companies",
    description: "All outside companies; also gates the Clients view",
    group: "Sales",
  },
  DEALS: { label: "Deals", description: "Sales opportunities and pipeline", group: "Sales" },
  QUOTATIONS: {
    label: "Quotations",
    description:
      "Quotations on deals. Scope follows the deal's owner. Send emails them; Configure sets numbering, validity, default texts, quotation templates and their images.",
    group: "Sales",
  },
  PROFORMAS: { label: "Proformas", description: "Proforma invoices", group: "Sales" },
  BILLING: {
    label: "Billing",
    description: "Billing cycles, payments and tax invoices",
    group: "Finance",
  },
  CLIENT_SERVICES: {
    label: "Client services",
    description:
      "Services delivered to clients; Own means assigned to you. Send asks clients for documents by email",
    group: "Delivery",
  },
  CATALOG: {
    label: "Catalog",
    description:
      "Services, packages and default prices. Edit changes default prices. View lets staff pick them on deals. Scope does not apply",
    group: "Delivery",
  },
  REMINDERS: {
    label: "Reminders",
    description:
      "Reminder settings, including payment emails to clients. Configure changes them",
    group: "Delivery",
  },
  ACTIVITIES: { label: "Activities", description: "Calls, meetings and notes", group: "Work" },
  TASKS: {
    label: "Follow-ups",
    description: "Planned calls and other actions; Own means assigned to you",
    group: "Work",
  },
  REPORTS: { label: "Reports", description: "Reports and dashboards", group: "Administration" },
  USERS: { label: "Users", description: "Team members and teams. Configure lets them send password reset links and set passwords for the people they manage", group: "Administration" },
  ROLES: {
    label: "Roles",
    description: "Roles and permissions. Scope does not apply",
    group: "Administration",
  },
  SETTINGS: {
    label: "Settings",
    description: "Company settings. Scope does not apply",
    group: "Administration",
  },
  IMPORTS: {
    label: "Imports",
    description: "Bulk data imports. Scope does not apply",
    group: "Administration",
  },
  AUDIT_LOG: {
    label: "Audit log",
    description:
      "Every recorded change across the company. View only, always the whole company",
    group: "Administration",
  },
  INTEGRATIONS: {
    label: "Integrations",
    description:
      "Meta lead ads and other connections. View sees the connection and the leads it received; Configure connects, switches Pages and forms on and chooses who holds new leads. Always the whole company",
    group: "Administration",
  },
};

/**
 * Modules that are always for the whole company and allow only these actions (the server refuses
 * more): the audit log is view only; integrations also have Configure.
 */
export const COMPANY_ONLY_ACTIONS: Partial<
  Record<PermissionModule, PermissionAction[]>
> = {
  AUDIT_LOG: ["view"],
  INTEGRATIONS: ["view", "configure"],
};

export const isCompanyOnlyModule = (module: PermissionModule): boolean =>
  module in COMPANY_ONLY_ACTIONS;

/** Enum order, matching the API response order. */
export const PERMISSION_MODULES = Object.keys(
  PERMISSION_MODULE_META,
) as PermissionModule[];

export const CAPABILITIES: { action: PermissionAction; label: string }[] = [
  { action: "view", label: "View" },
  { action: "create", label: "Add" },
  { action: "edit", label: "Edit" },
  { action: "delete", label: "Delete" },
  { action: "import", label: "Import" },
  { action: "export", label: "Export" },
  { action: "assign", label: "Assign" },
  { action: "send", label: "Send" },
  { action: "configure", label: "Configure" },
];

export const SCOPE_LABELS: Record<PermissionScope, string> = {
  OWN: "Own",
  TEAM: "Team",
  COMPANY: "Company",
};

export const SCOPES: PermissionScope[] = ["OWN", "TEAM", "COMPANY"];

function blankEntry(module: PermissionModule): RolePermissionEntry {
  return {
    module,
    scope: isCompanyOnlyModule(module) ? "COMPANY" : "OWN",
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
  };
}

export function emptyPermissions(): RolePermissionEntry[] {
  return PERMISSION_MODULES.map(blankEntry);
}

/** Always returns one entry per module, in enum order. Missing modules are all false. */
export function normalizePermissions(
  entries: RolePermissionEntry[],
): RolePermissionEntry[] {
  const byModule = new Map(entries.map((e) => [e.module, e]));
  return PERMISSION_MODULES.map((m) => {
    const found = byModule.get(m);
    return found ? { ...blankEntry(m), ...found } : blankEntry(m);
  });
}
