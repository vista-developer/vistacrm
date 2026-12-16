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
