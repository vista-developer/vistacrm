import {
  PermissionModule,
  PermissionScope,
  SystemRole,
} from '../../src/generated/prisma/client';

export type Capability =
  | 'canView'
  | 'canCreate'
  | 'canEdit'
  | 'canDelete'
  | 'canImport'
  | 'canExport'
  | 'canAssign'
  | 'canSend'
  | 'canConfigure';

export type PermissionDefault = {
  scope: PermissionScope;
  flags: readonly Capability[];
};

export type BuiltInRole = {
  code: SystemRole;
  name: string;
  description: string;
  /** Matrix rows; null for Super Admin (code-level bypass, no rows). */
  matrix: Record<PermissionModule, PermissionDefault> | null;
};

export const ALL_CAPABILITIES: readonly Capability[] = [
  'canView',
  'canCreate',
  'canEdit',
  'canDelete',
  'canImport',
  'canExport',
  'canAssign',
  'canSend',
  'canConfigure',
];

export const PERMISSION_MODULES: readonly PermissionModule[] = [
  'LEADS',
  'CONTACTS',
  'ACCOUNTS',
  'DEALS',
  'QUOTATIONS',
  'PROFORMAS',
  'BILLING',
  'CLIENT_SERVICES',
  'CATALOG',
  'REMINDERS',
  'ACTIVITIES',
  'TASKS',
  'REPORTS',
  'USERS',
  'ROLES',
  'SETTINGS',
  'IMPORTS',
  'AUDIT_LOG',
  'INTEGRATIONS',
];

const CODE_TO_CAPABILITY: Record<string, Capability> = {
  V: 'canView',
  C: 'canCreate',
  E: 'canEdit',
  D: 'canDelete',
  Im: 'canImport',
  Ex: 'canExport',
  As: 'canAssign',
  Se: 'canSend',
  Cf: 'canConfigure',
};

/** Parses 'V C E' style capability strings; '' or '-' means no capabilities. */
function p(scope: PermissionScope, codes: string): PermissionDefault {
  const flags =
    codes === '-' || codes === ''
      ? []
      : codes.split(' ').map((c) => {
          const cap = CODE_TO_CAPABILITY[c];
          if (!cap) throw new Error(`Unknown capability code: ${c}`);
          return cap;
        });
  return { scope, flags };
}

const NONE = p('OWN', '-');
// AUDIT_LOG has no scope: the database requires COMPANY on every row, even a switched-off one.
const NONE_COMPANY = p('COMPANY', '-');

const ADMIN: Record<PermissionModule, PermissionDefault> = {
  LEADS: p('COMPANY', 'V C E D Im Ex As Cf'),
  CONTACTS: p('COMPANY', 'V C E D Im Ex As'),
  ACCOUNTS: p('COMPANY', 'V C E D Im Ex As'),
  DEALS: p('COMPANY', 'V C E D Ex As Cf'),
  QUOTATIONS: p('COMPANY', 'V C E D Ex As Se Cf'),
  PROFORMAS: p('COMPANY', 'V C E D Ex As Se Cf'),
  BILLING: p('COMPANY', 'V C E D Ex As Se Cf'),
  CLIENT_SERVICES: p('COMPANY', 'V C E D Ex As Se Cf'),
  CATALOG: p('COMPANY', 'V C E D Cf'),
  REMINDERS: p('COMPANY', 'V C E D Cf'),
  ACTIVITIES: p('COMPANY', 'V C E D Ex As'),
  TASKS: p('COMPANY', 'V C E D Ex As'),
  REPORTS: p('COMPANY', 'V Ex'),
  USERS: p('COMPANY', 'V C E As Cf'),
  ROLES: NONE,
  SETTINGS: p('COMPANY', 'V'),
  IMPORTS: p('COMPANY', 'V C Im'),
  AUDIT_LOG: p('COMPANY', 'V'),
  INTEGRATIONS: p('COMPANY', 'V Cf'),
};

const MANAGER: Record<PermissionModule, PermissionDefault> = {
  LEADS: p('TEAM', 'V C E Ex As'),
  CONTACTS: p('TEAM', 'V C E Ex As'),
  ACCOUNTS: p('TEAM', 'V C E Ex As'),
  DEALS: p('TEAM', 'V C E Ex As'),
  QUOTATIONS: p('TEAM', 'V C E Se'),
  PROFORMAS: p('TEAM', 'V C E Se'),
  BILLING: p('TEAM', 'V'),
  CLIENT_SERVICES: p('TEAM', 'V E As Se'),
  CATALOG: p('COMPANY', 'V'),
  REMINDERS: p('COMPANY', 'V'),
  ACTIVITIES: p('TEAM', 'V C E As'),
  TASKS: p('TEAM', 'V C E As'),
  REPORTS: p('TEAM', 'V Ex'),
  USERS: p('TEAM', 'V'),
  ROLES: NONE,
  SETTINGS: NONE,
  IMPORTS: NONE,
  AUDIT_LOG: NONE_COMPANY,
  INTEGRATIONS: NONE_COMPANY,
};

const SALES: Record<PermissionModule, PermissionDefault> = {
  LEADS: p('OWN', 'V C E'),
  CONTACTS: p('OWN', 'V C E'),
  ACCOUNTS: p('OWN', 'V C E'),
  DEALS: p('OWN', 'V C E'),
  QUOTATIONS: p('OWN', 'V C E Se'),
  PROFORMAS: p('OWN', 'V C E Se'),
  BILLING: p('OWN', 'V'),
  // Salespeople also do the accounting and tax work (developer decision, 2026-12-23):
  // they may work on services assigned to them, not reassign, add, pause or end.
  CLIENT_SERVICES: p('OWN', 'V E Se'),
  CATALOG: p('COMPANY', 'V'),
  REMINDERS: NONE,
  ACTIVITIES: p('OWN', 'V C E'),
  TASKS: p('OWN', 'V C E'),
  REPORTS: p('OWN', 'V'),
  USERS: NONE,
  ROLES: NONE,
  SETTINGS: NONE,
  IMPORTS: NONE,
  AUDIT_LOG: NONE_COMPANY,
  INTEGRATIONS: NONE_COMPANY,
};

const SERVICE_STAFF: Record<PermissionModule, PermissionDefault> = {
  LEADS: NONE,
  CONTACTS: p('COMPANY', 'V'),
  ACCOUNTS: p('COMPANY', 'V'),
  DEALS: NONE,
  QUOTATIONS: NONE,
  PROFORMAS: NONE,
  BILLING: NONE,
  // OWN on CLIENT_SERVICES means assigned services (assigneeId = user.id).
  CLIENT_SERVICES: p('OWN', 'V E Se'),
  CATALOG: NONE,
  REMINDERS: NONE,
  ACTIVITIES: p('OWN', 'V C'),
  TASKS: p('OWN', 'V C E'),
  REPORTS: NONE,
  USERS: NONE,
  ROLES: NONE,
  SETTINGS: NONE,
  IMPORTS: NONE,
  AUDIT_LOG: NONE_COMPANY,
  INTEGRATIONS: NONE_COMPANY,
};

export const BUILT_IN_ROLES: readonly BuiltInRole[] = [
  {
    code: SystemRole.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'Full access through a code-level bypass. Not configurable.',
    matrix: null,
  },
  {
    code: SystemRole.ADMIN,
    name: 'Admin',
    description: 'Manages the company configuration and all records.',
    matrix: ADMIN,
  },
  {
    code: SystemRole.MANAGER,
    name: 'Manager',
    description: 'Oversees a team and its records.',
    matrix: MANAGER,
  },
  {
    code: SystemRole.SALES,
    name: 'Sales',
    description: 'Works own leads, deals and quotations.',
    matrix: SALES,
  },
  {
    code: SystemRole.SERVICE_STAFF,
    name: 'Service Staff',
    description: 'Delivers assigned client services.',
    matrix: SERVICE_STAFF,
  },
];

/** The built-in role preselected for new users. */
export const DEFAULT_ROLE_CODE: SystemRole = SystemRole.SALES;
