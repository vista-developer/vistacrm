import type { AuthUser } from '../common/types/auth-user';
import type { SystemRole } from '../generated/prisma/client';

export type { Paginated } from '../common/types/paginated';

export type UserStatus = 'ACTIVE' | 'INVITED' | 'INACTIVE';

export type UserRef = { id: string; name: string; isActive: boolean };

/** Plan 28d: a profile picture is only its id on the wire. */
export type AvatarRef = { id: string };

/** A person as shown next to a record: name, inactive flag, picture. */
export type PersonRef = UserRef & { avatar: AvatarRef | null };

export type MyProfile = {
  id: string;
  name: string;
  email: string;
  avatar: AvatarRef | null;
  emailSignature: string | null;
  role: { id: string; name: string; systemRole: SystemRole | null };
  team: { id: string; name: string } | null;
  reportingManager: PersonRef | null;
  /** User.createdAt, ISO. */
  memberSince: string;
  /** False: the name is admin-only (plan 28d, Q1). */
  canEditName: boolean;
  updatedAt: string;
};

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  avatar: AvatarRef | null;
  status: UserStatus;
  role: { id: string; name: string; systemRole: SystemRole | null };
  team: { id: string; name: string } | null;
  reportingManager: PersonRef | null;
  createdAt: string;
  actions: {
    editDetails: boolean;
    editAssignment: boolean;
    changeStatus: boolean;
    resendInvite: boolean;
    /** USERS Configure, manageable, not self, active, has set a password. */
    sendResetLink: boolean;
    /** USERS Configure, manageable, not self, active (invited people included). */
    setPassword: boolean;
  };
  lockReason: string | null;
};

/** Plan 28e, 4.1. No link or token. */
export type PasswordResetLinkResult = {
  /** False when the send failed; the link exists but did not arrive. */
  emailSent: boolean;
  expiresInMinutes: number;
};

export type UserDetail = UserSummary & {
  emailSignature: string | null;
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

export type UserOption = {
  id: string;
  name: string;
  email: string;
  avatar: AvatarRef | null;
};

export type TeamSummary = {
  id: string;
  name: string;
  manager: PersonRef;
  memberCount: number;
  updatedAt: string;
  actions: { edit: boolean; delete: boolean };
};

export type TeamDetail = TeamSummary & {
  members: (PersonRef & {
    email: string;
    roleName: string;
    manageable: boolean;
  })[];
};

export type OwnerOption = PersonRef;

export type AssigneeOption = {
  id: string;
  name: string;
  roleName: string;
  invited: boolean;
  avatar: AvatarRef | null;
};

/** A person a reminder goes to, with what they may see (plan 17, 5.1). */
export type Recipient = {
  id: string;
  companyId: string;
  name: string;
  email: string;
  isActive: boolean;
  /** Plan 28d, Q2: the signature an automatic email signs with. */
  emailSignature: string | null;
  /** The company's time zone. */
  timeZone: string;
  access: Pick<
    AuthUser,
    'id' | 'companyId' | 'companyRole' | 'permissions' | 'teamScopeUserIds'
  >;
};

/** One "Assigned to" value of an import file after matching (plan 27, 5.7). */
export type ImportAssignee = { id: string; assignable: boolean } | 'AMBIGUOUS';
