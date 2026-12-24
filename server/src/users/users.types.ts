import type { AuthUser } from '../common/types/auth-user';
import type { SystemRole } from '../generated/prisma/client';

export type { Paginated } from '../common/types/paginated';

export type UserStatus = 'ACTIVE' | 'INVITED' | 'INACTIVE';

export type UserRef = { id: string; name: string; isActive: boolean };

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  role: { id: string; name: string; systemRole: SystemRole | null };
  team: { id: string; name: string } | null;
  reportingManager: UserRef | null;
  createdAt: string;
  actions: {
    editDetails: boolean;
    editAssignment: boolean;
    changeStatus: boolean;
    resendInvite: boolean;
  };
  lockReason: string | null;
};

export type UserDetail = UserSummary & {
  managedTeams: { id: string; name: string }[];
  /** Active direct reports only (the ones that block deactivation). */
  directReportCount: number;
  updatedAt: string;
};

export type RoleOption = {
  id: string;
  name: string;
  systemRole: SystemRole | null;
  isDefault: boolean;
};

export type UserOption = { id: string; name: string; email: string };

export type TeamSummary = {
  id: string;
  name: string;
  manager: UserRef;
  memberCount: number;
  updatedAt: string;
  actions: { edit: boolean; delete: boolean };
};

export type TeamDetail = TeamSummary & {
  members: (UserRef & {
    email: string;
    roleName: string;
    manageable: boolean;
  })[];
};

export type OwnerOption = UserRef;

export type AssigneeOption = {
  id: string;
  name: string;
  roleName: string;
  invited: boolean;
};

/** A person a reminder goes to, with what they may see (plan 17, 5.1). */
export type Recipient = {
  id: string;
  companyId: string;
  name: string;
  email: string;
  isActive: boolean;
  /** The company's time zone. */
  timeZone: string;
  access: Pick<
    AuthUser,
    'id' | 'companyId' | 'companyRole' | 'permissions' | 'teamScopeUserIds'
  >;
};

/** One "Assigned to" value of an import file after matching (plan 27, 5.7). */
export type ImportAssignee = { id: string; assignable: boolean } | 'AMBIGUOUS';
