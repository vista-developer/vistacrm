export type ApiEnvelope<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
    };

export type ApiError = {
  status: number;
  message: string;
  fieldErrors?: Record<string, string[]>;
  retryAfterSeconds?: number;
};

export type SystemRole =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "MANAGER"
  | "SALES"
  | "SERVICE_STAFF";

export type PermissionModule =
  | "LEADS"
  | "CONTACTS"
  | "ACCOUNTS"
  | "DEALS"
  | "QUOTATIONS"
  | "PROFORMAS"
  | "BILLING"
  | "CLIENT_SERVICES"
  | "CATALOG"
  | "REMINDERS"
  | "ACTIVITIES"
  | "TASKS"
  | "REPORTS"
  | "USERS"
  | "ROLES"
  | "SETTINGS"
  | "IMPORTS"
  | "AUDIT_LOG"
  | "INTEGRATIONS";

export type PermissionScope = "OWN" | "TEAM" | "COMPANY";

export type PermissionFlags = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  import: boolean;
  export: boolean;
  assign: boolean;
  send: boolean;
  configure: boolean;
};

export type PermissionEntry = PermissionFlags & { scope: PermissionScope };

export type PermissionMatrix = Record<PermissionModule, PermissionEntry>;

export type MeResponse = {
  user: {
    id: string;
    email: string;
    name: string;
    avatar?: AvatarRef | null;
    teamId: string | null;
    reportingManagerId: string | null;
  };
  company: { id: string; name: string; timezone: string };
  role: {
    id: string;
    code: string;
    name: string;
    systemRole: SystemRole | null;
  };
  isSuperAdmin: boolean;
  permissions: PermissionMatrix;
};

export type LoginResponse = {
  accessToken: string;
  accessTokenExpiresAt: string;
  me: MeResponse;
};

export type ForgotPasswordRequest = { email: string };

export type ResetPasswordRequest = { token: string; newPassword: string };

export type RefreshResponse = {
  accessToken: string;
  accessTokenExpiresAt: string;
};

export type PermissionAction = keyof PermissionFlags;

export type RolePermissionEntry = PermissionEntry & { module: PermissionModule };

export type RoleSummary = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  systemRole: SystemRole | null;
  isSystem: boolean;
  isDefault: boolean;
  userCount: number;
  updatedAt: string;
  editable: boolean;
  deletable: boolean;
  lockReason: string | null;
};

export type RoleDetail = RoleSummary & {
  permissions: RolePermissionEntry[];
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};

export type SaveRoleRequest = {
  name: string;
  description?: string;
  permissions: RolePermissionEntry[];
};

export type ListRolesParams = {
  page?: number;
  limit?: number;
  search?: string;
  sort?: "name" | "-name";
};

export type UserStatus = "ACTIVE" | "INVITED" | "INACTIVE";

export type UserRef = { id: string; name: string; isActive: boolean };

export type UpdateMyProfileRequest = { emailSignature?: string | null; name?: string };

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
  /** False: the name is changed by an admin. */
  canEditName: boolean;
  updatedAt: string;
};

export type UserSummary = {
  id: string;
  name: string;
  avatar: AvatarRef | null;
  email: string;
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
    sendResetLink: boolean;
    setPassword: boolean;
  };
  lockReason: string | null;
};

export type PasswordResetLinkResult = {
  emailSent: boolean;
  expiresInMinutes: number;
};

export type UserDetail = UserSummary & {
  emailSignature: string | null;
  managedTeams: { id: string; name: string }[];
  directReportCount: number;
  updatedAt: string;
};

export type RoleOption = {
  id: string;
  name: string;
  systemRole: SystemRole | null;
  isDefault: boolean;
};

export type UserOption = { id: string; name: string; email: string; avatar?: AvatarRef | null };

export type TeamSummary = {
  id: string;
  name: string;
  manager: PersonRef;
  memberCount: number;
  updatedAt: string;
  actions: { edit: boolean; delete: boolean };
};

export type TeamDetail = TeamSummary & {
  members: (PersonRef & { email: string; roleName: string; manageable?: boolean })[];
};

export type UserStatusFilter = UserStatus | "ALL";

export type ListUsersParams = {
  page?: number;
  limit?: number;
  search?: string;
  roleId?: string;
  teamId?: string;
  noTeam?: boolean;
  status?: UserStatusFilter;
  sort?: "name" | "-name" | "email" | "-email" | "createdAt" | "-createdAt";
};

export type ListUserOptionsParams = { search?: string; limit?: number };

export type CreateUserRequest = {
  name: string;
  email: string;
  companyRoleId: string;
  teamId?: string;
  reportingManagerId?: string;
};

export type CreateUserResponse = { user: UserDetail; inviteEmailSent: boolean };

export type UpdateUserRequest = {
  name?: string;
  email?: string;
  emailSignature?: string | null;
};

export type UpdateUserAssignmentRequest = {
  companyRoleId?: string;
  teamId?: string | null;
  reportingManagerId?: string | null;
};

export type ListTeamsParams = {
  page?: number;
  limit?: number;
  search?: string;
  sort?: "name" | "-name";
};

export type CreateTeamRequest = {
  name: string;
  managerId: string;
  memberIds?: string[];
};

export type UpdateTeamRequest = { name?: string; managerId?: string };

export type AccountStatus = "PROSPECT" | "ACTIVE" | "PAUSED" | "CHURNED";

export type TagColor = "blue" | "violet" | "teal" | "amber" | "rose" | "green";

export type TagRef = { id: string; name: string; color: TagColor | null };

// Lead sources and tag management (feature 09). Mirrors section 4 of plans/09-lead-sources-tags.md.
export type LeadSource = {
  id: string;
  name: string;
  isActive: boolean;
  /** A built-in source (its key is not returned). It can be renamed but not deleted. */
  builtIn: boolean;
  actions: { delete: boolean };
};

// Deal stages (feature 12). Mirrors section 4 of plans/12-pipelines-stages.md.
export type PipelineStageType = "OPEN" | "WON" | "LOST";

export type PipelineStage = {
  id: string;
  name: string;
  type: PipelineStageType;
  systemKey: "AWAITING_PAYMENT" | null;
  probability: number;
  /** move and remove are false on the fixed stages; editProbability is false on Won and Lost. */
  actions: { move: boolean; editProbability: boolean; remove: boolean };
};

/** Stages in display order: movable ones, Awaiting Payment, Won, Lost. The first is where new deals start. */
export type Pipeline = { id: string; name: string; stages: PipelineStage[] };
export type CreateStageRequest = { name: string; probability: number };
export type UpdateStageRequest = { name?: string; probability?: number };

export type ManagedTag = TagRef & {
  /** Records the caller can see, archived ones included. Null: the caller may not view that module. */
  usage: {
    companies: number | null;
    contacts: number | null;
    leads: number | null;
    deals: number | null;
  };
  /** False unless the caller can see every company and every contact. */
  actions: { merge: boolean; delete: boolean };
};

export type TagSort = "name" | "-name";
export type ListTagsParams = {
  page?: number;
  limit?: number;
  search?: string;
  sort?: TagSort;
};
export type CreateLeadSourceRequest = { name: string };
export type UpdateLeadSourceRequest = { name?: string; isActive?: boolean };
export type CreateTagRequest = { name: string; color?: TagColor };
export type UpdateTagRequest = { name?: string; color?: TagColor | null };

export type AccountRef = {
  id: string;
  name: string;
  status: AccountStatus;
  archived: boolean;
};

export type AccountSummary = {
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  status: AccountStatus;
  industry: string | null;
  size: string | null;
  city: string | null;
  country: string | null;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    archive: boolean;
    unarchive: boolean;
    reassign: boolean;
  };
};

export type AccountDetail = AccountSummary & {
  trn: string | null;
  tradeLicenseNumber: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  region: string | null;
  postalCode: string | null;
  createdBy: UserRef;
  parent: AccountRef | null;
  parentHidden: boolean;
  children: AccountRef[];
};

export type DuplicateReason = "NAME" | "DOMAIN" | "TRN";

export type AccountDuplicates = {
  matches: (AccountRef & {
    domain: string | null;
    owner: UserRef;
    reasons: DuplicateReason[];
  })[];
  hiddenCount: number;
};

export type AccountOption = { id: string; name: string; domain: string | null };
export type OwnerOption = PersonRef;
export type TagOption = TagRef;

export type AccountSort =
  | "name"
  | "-name"
  | "updatedAt"
  | "-updatedAt"
  | "createdAt"
  | "-createdAt";

export type ListAccountsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  statuses?: string;
  ownerIds?: string;
  tagIds?: string;
  industries?: string;
  archived?: boolean;
  sort?: AccountSort;
};

export type CheckAccountDuplicatesParams = {
  name?: string;
  website?: string;
  trn?: string;
  excludeId?: string;
};

export type ListAccountOptionsParams = {
  search?: string;
  excludeId?: string;
  limit?: number;
};

export type ListOwnerOptionsParams = {
  module: PermissionModule;
  search?: string;
  limit?: number;
};

export type ListTagOptionsParams = { search?: string; limit?: number };

/** Optional strings are omitted when unchanged; on update `null` clears the field. */
export type AccountFields = {
  name: string;
  website: string | null;
  trn: string | null;
  tradeLicenseNumber: string | null;
  industry: string | null;
  size: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  parentAccountId: string | null;
  /** Existing tags and new names together are the complete list; both absent leaves tags unchanged. */
  tagIds: string[];
  tagNames: string[];
};

export type CreateAccountRequest = Partial<Omit<AccountFields, "name">> & { name: string };
export type UpdateAccountRequest = Partial<AccountFields>;

export type ContactSummary = {
  id: string;
  firstName: string;
  lastName: string | null;
  /** "First Last", built on the server. */
  name: string;
  jobTitle: string | null;
  email: string | null;
  /** E.164. */
  phone: string | null;
  /** Null when there is no company or it is not visible to the user. */
  account: AccountRef | null;
  /** Linked to a company the user cannot see. */
  accountHidden: boolean;
  isPrimary: boolean;
  isBillingContact: boolean;
  isDocumentsContact: boolean;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    archive: boolean;
    unarchive: boolean;
    reassign: boolean;
  };
};

export type ContactDetail = ContactSummary & { createdBy: UserRef };

export type ContactDuplicateReason = "EMAIL" | "PHONE" | "NAME";

export type ContactDuplicates = {
  matches: {
    id: string;
    name: string;
    archived: boolean;
    account: AccountRef | null;
    owner: UserRef;
    reasons: ContactDuplicateReason[];
  }[];
  hiddenCount: number;
};

export type ContactSort =
  | "name"
  | "-name"
  | "updatedAt"
  | "-updatedAt"
  | "createdAt"
  | "-createdAt"
  | "role";

export type ContactRole = "PRIMARY" | "BILLING";

export type ListContactsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  ownerIds?: string;
  tagIds?: string;
  accountIds?: string;
  /** Also match contacts with no company (OR with `accountIds`). */
  noAccount?: boolean;
  /** Comma-separated `ContactRole` values. */
  roles?: string;
  archived?: boolean;
  sort?: ContactSort;
};

export type CheckContactDuplicatesParams = {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  accountId?: string;
  excludeId?: string;
};

/** On update, `undefined` leaves a field unchanged and `null` clears it. */
export type ContactFields = {
  firstName: string;
  lastName: string | null;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  accountId: string | null;
  isPrimary: boolean;
  isBillingContact: boolean;
  isDocumentsContact: boolean;
  /** Existing tags and new names together are the complete list; both absent leaves tags unchanged. */
  tagIds: string[];
  tagNames: string[];
};

export type CreateContactRequest = Partial<Omit<ContactFields, "firstName">> & {
  firstName: string;
};
export type UpdateContactRequest = Partial<ContactFields>;

// Ownership and reassignment (feature 08). Mirrors section 4 of plans/08-ownership-reassignment.md.

/** Values are PermissionModule values. */
export type ReassignEntity = "ACCOUNTS" | "CONTACTS" | "LEADS" | "DEALS";

export type SkipReason = "NOT_FOUND" | "OWNER_CHANGED" | "SAME_OWNER";

export type ReassignResult = {
  moved: number;
  /** 0 unless `withContacts`. */
  contactsMoved: number;
  skipped: { id: string; reason: SkipReason }[];
};

/** What a hand-over can move: the four records, and the person's open follow-ups (`TASKS`). */
export type HandOverEntity = ReassignEntity | "TASKS";

export type HandOverResult = { moved: number; remaining: number };

export type OwnedSummary = {
  /** Archived records are included. */
  items: { entity: HandOverEntity; count: number; canMove: boolean }[];
  /** False when the user may own records the caller cannot see. */
  complete: boolean;
};

export type AssigneeOption = {
  id: string;
  name: string;
  roleName: string;
  invited: boolean;
  avatar?: AvatarRef | null;
};

export type ReassignRecordsRequest = {
  entity: ReassignEntity;
  /** `ownerId` is the owner the user saw on screen. */
  records: { id: string; ownerId: string }[];
  newOwnerId: string;
  withContacts?: boolean;
};

export type HandOverRequest = {
  entity: HandOverEntity;
  fromUserId: string;
  newOwnerId: string;
};

export type OwnedSummaryParams = { ownerId: string };

export type ListAssigneeOptionsParams = {
  /** Comma-separated `HandOverEntity` values. */
  modules: string;
  search?: string;
  excludeId?: string;
  limit?: number;
};

/** The deal's catalog item in `deal.updated` history. Older rows hold "SERVICE:<id>" / "PACKAGE:<id>". */
export type HistoryCatalogItem = {
  kind: "SERVICE" | "PACKAGE";
  id: string;
  name: string;
};
export type HistoryValue =
  | string
  | boolean
  | string[]
  | HistoryCatalogItem
  | null;

/**
 * Display-ready raw values. `fromHidden` / `toHidden`: that side names a company the reader
 * cannot see (or that no longer exists); the value is then null.
 */
export type HistoryChange = {
  field: string;
  from: HistoryValue;
  to: HistoryValue;
  fromHidden?: true;
  toHidden?: true;
};

export type HistoryAction =
  | "CREATED"
  | "UPDATED"
  | "ARCHIVED"
  | "UNARCHIVED"
  | "REASSIGNED"
  | "ASSIGNMENT_KEPT"
  | "ACTIVITY_EDITED"
  | "CONVERTED"
  | "CONVERSION_UNDONE"
  | "ACTIVITY_DELETED"
  | "FILE_ADDED"
  | "FILE_RENAMED"
  | "FILE_DELETED";

export type HistoryItem = {
  id: string;
  action: HistoryAction;
  at: string;
  actor: PersonRef | null;
  /** UPDATED only, else empty. */
  changes: HistoryChange[];
  /** REASSIGNED only; ASSIGNMENT_KEPT puts the kept owner in toOwner. */
  fromOwner: PersonRef | null;
  toOwner: PersonRef | null;
  via: "DIRECT" | "COMPANY" | "HANDOVER" | null;
  /** FILE_ADDED, FILE_RENAMED and FILE_DELETED only. Never a file name. */
  fileKind?: FileKind | null;
  /** CONVERSION_UNDONE: what was deleted. Kinds, never names. Empty for other actions. */
  deletedKinds: UndoKind[];
  /** ACTIVITY_EDITED and ACTIVITY_DELETED only. */
  activityType: ActivityType | null;
};

// Activities and the timeline (feature 14). Mirrors sections 4 and 6 of plans/14-activities-timeline.md.
export type ActivityType = "NOTE" | "CALL" | "WHATSAPP" | "MEETING" | "EMAIL";

export type ActivityOrigin = {
  entity: ReassignEntity;
  id: string;
  name: string;
};

export type TimelineActivity = {
  kind: "ACTIVITY";
  id: string;
  type: ActivityType;
  /** When it happened (occurredAt). */
  at: string;
  subject: string | null;
  body: string;
  author: PersonRef;
  editedAt: string | null;
  /** Null when it was logged on the record being viewed. */
  origin: ActivityOrigin | null;
  actions: { edit: boolean; delete: boolean };
};

export type TimelineChange = { kind: "CHANGE" } & HistoryItem;

export type TimelineItem = TimelineActivity | TimelineChange;

export type Timeline = { items: TimelineItem[]; nextCursor: string | null };

export type TimelineShow = "ALL" | "ACTIVITIES";

export type TimelineArg = {
  entity: ReassignEntity;
  id: string;
  show: TimelineShow;
};

export type CreateActivityRequest = {
  entity: ReassignEntity;
  recordId: string;
  type: ActivityType;
  body: string;
  subject?: string;
  /** Company time zone, "YYYY-MM-DD". Not for notes. */
  date?: string;
  /** Company time zone, "HH:mm". Not for notes. */
  time?: string;
};

/** Only changed fields. `date` and `time` go together. `subject: null` clears it. */
export type UpdateActivityRequest = {
  id: string;
  body?: string;
  subject?: string | null;
  date?: string;
  time?: string;
};

export type HistoryParams = { id: string; page?: number; limit?: number };

// Leads (feature 10). Mirrors section 4.1 of plans/10-leads.md.
export type LeadStatus =
  | "NEW"
  | "ATC"
  | "CONTACTED"
  | "QUALIFIED"
  | "UNQUALIFIED"
  | "JUNK"
  | "CONVERTED";

export type LeadUnqualifiedReason =
  | "NOT_INTERESTED"
  | "NO_BUDGET"
  | "SERVICE_NOT_OFFERED"
  | "CHOSE_ANOTHER_FIRM"
  | "UNREACHABLE"
  | "DUPLICATE"
  | "INVALID_DETAILS"
  | "SPAM"
  | "JOB_SEEKER"
  | "COMPETITOR"
  | "AFFILIATE"
  | "OTHER";

export type LeadSourceOption = { id: string; name: string; isActive: boolean };

export type LeadListItem = {
  id: string;
  name: string;
  companyName: string | null;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  status: LeadStatus;
  source: LeadSourceOption | null;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  /** The earliest open follow-up, or null. */
  nextFollowUpAt: string | null;
  /** An automatic lead that waits with its holding person until someone assigns it (feature 28). */
  needsAssigning: boolean;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    reassign: boolean;
    archive: boolean;
    unarchive: boolean;
  };
};

export type LeadIntakeAnswer = { question: string; answer: string };

export type ConversionRef = { id: string; name: string };

export type LeadDetail = LeadListItem & {
  conversion: {
    at: string;
    account: ConversionRef | null;
    contact: ConversionRef | null;
    /** Null when there is none or the reader cannot see it. */
    deal: ConversionRef | null;
  } | null;
  requirement: string | null;
  /** As stored; empty when none. */
  intakeAnswers: LeadIntakeAnswer[];
  /** Usable number for tel: and WhatsApp; null when the stored phone is not usable. */
  phoneE164: string | null;
  unqualifiedReason: LeadUnqualifiedReason | null;
  unqualifiedNote: string | null;
  /** Null: added automatically. */
  createdBy: UserRef | null;
  /** When the lead started waiting to be assigned; null when it does not. */
  assignPendingSince: string | null;
  actions: LeadListItem["actions"] & {
    addNote: boolean;
    /** LEADS configure, converted and not archived. */
    undoConversion: boolean;
    /** Needs assigning, the reader may assign and the lead is in scope. */
    keepOwner: boolean;
  };
};

// Undo conversion (feature 11a). Mirrors section 4 of plans/11a-undo-conversion.md.
export type UndoKind = "ACCOUNT" | "CONTACT" | "DEAL";

export type UndoReason =
  | "NOT_CREATED"
  | "HIDDEN"
  | "NO_PERMISSION"
  | "CLIENT"
  | "OTHER_CONTACTS"
  | "OTHER_DEALS"
  | "OTHER_LEADS"
  | "OTHER_COMPANIES"
  | "OTHER_RECORDS";

export type UndoItem = {
  kind: UndoKind;
  /** Null when hidden. */
  id: string | null;
  /** Null when hidden. */
  name: string | null;
  /** Ignoring `needs`. */
  canDelete: boolean;
  /** Empty when canDelete. */
  reasons: UndoReason[];
  /** Edited, moved, tagged, reassigned or archived since the conversion. */
  changed: boolean;
  archived: boolean;
  /** Can be deleted only if these are deleted too. */
  needs: UndoKind[];
};

/** Closed deal (by stage type): the whole undo is refused and `items` is empty. */
export type UndoPreview = {
  convertedAt: string;
  blocked: "WON" | "LOST" | null;
  items: UndoItem[];
};

export type UndoResult = {
  lead: LeadDetail;
  deleted: UndoKind[];
  /** Asked to delete, but the server kept it. */
  kept: UndoKind[];
};

export type FileKind = "PDF" | "IMAGE" | "WORD" | "EXCEL" | "CSV";

/** A record that can hold files: the four CRM records and, from feature 24, a piece of service work. */
export type FileEntity = ReassignEntity | "SERVICE_CYCLES";

/** A file on a record (feature 16). `home` is where it was added; the routes use it. */
export type RecordFile = {
  id: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  uploadedBy: UserRef;
  createdAt: string;
  /** PDF, JPG, PNG, WebP. */
  previewable: boolean;
  home: { entity: FileEntity; id: string; name: string };
  actions: { rename: boolean; delete: boolean };
};

export type LeadDuplicateReason = "EMAIL" | "PHONE" | "COMPANY_NAME" | "DOMAIN";

export type LeadDuplicates = {
  matches: {
    entity: "LEAD" | "CONTACT" | "ACCOUNT";
    id: string;
    name: string;
    /** Company name (lead, contact) or domain (company). */
    detail: string | null;
    /** Leads only. */
    leadStatus: LeadStatus | null;
    archived: boolean;
    owner: UserRef;
    reasons: LeadDuplicateReason[];
  }[];
  hiddenCount: number;
};

export type LeadSort =
  | "name"
  | "-name"
  | "createdAt"
  | "-createdAt"
  | "updatedAt"
  | "-updatedAt"
  | "nextFollowUpAt"
  | "-nextFollowUpAt";

export type LeadFollowUpFilter = "OVERDUE" | "TODAY" | "UPCOMING" | "NONE";

export type ListLeadsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  ownerIds?: string;
  tagIds?: string;
  sourceIds?: string;
  statuses?: string;
  /** Comma-separated `LeadFollowUpFilter` values. */
  followUps?: string;
  /** Added between, company dates "YYYY-MM-DD", both ends included. */
  createdFrom?: string;
  createdTo?: string;
  archived?: boolean;
  /** Only leads that wait to be assigned (feature 28). */
  needsAssigning?: "true";
  sort?: LeadSort;
};

export type CheckLeadDuplicatesParams = {
  email?: string;
  phone?: string;
  companyName?: string;
  excludeId?: string;
};

export type ListLeadSourceOptionsParams = { includeInactive?: boolean };

/** On update, `undefined` leaves a field unchanged and `null` clears it. */
export type LeadFields = {
  name: string;
  sourceId: string;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  jobTitle: string | null;
  requirement: string | null;
  /** Existing tags and new names together are the complete list; both absent leaves tags unchanged. */
  tagIds: string[];
  tagNames: string[];
};

export type CreateLeadRequest = Partial<
  Omit<LeadFields, "name" | "sourceId">
> & {
  name: string;
  sourceId: string;
  /** Only with `LEADS.assign`; absent means the person adding the lead. */
  ownerId?: string;
};

export type UpdateLeadRequest = Partial<LeadFields> & {
  /** Never `CONVERTED`. */
  status?: Exclude<LeadStatus, "CONVERTED">;
  unqualifiedReason?: LeadUnqualifiedReason;
  unqualifiedNote?: string | null;
};


// Deals (feature 13). Mirrors section 4 of plans/13-deals.md.
export type BillingInterval = "ONE_TIME" | "MONTHLY" | "QUARTERLY" | "YEARLY";

export type DealLostReason =
  | "PRICE_TOO_HIGH"
  | "CHOSE_ANOTHER_FIRM"
  | "NO_RESPONSE"
  | "NOT_NEEDED_NOW"
  | "SERVICE_NOT_OFFERED"
  | "OTHER";

export type StageRef = {
  id: string;
  name: string;
  type: PipelineStageType;
  systemKey: "AWAITING_PAYMENT" | null;
};

export type DealListItem = {
  id: string;
  title: string;
  /** Decimal string, the price of one period. Never a number. */
  amount: string | null;
  currency: string;
  billingInterval: BillingInterval;
  /** Whether `amount` has VAT added on top or already inside it (feature 18). */
  vatMode: VatMode;
  /** Percent as text ("5.00"); null when there is no amount. All figures below come from the server. */
  vatRate: string | null;
  /** The revenue figure. */
  netAmount: string | null;
  vatAmount: string | null;
  totalAmount: string | null;
  /** The catalog item's current name (a link, not a copy). */
  catalogItem: DealCatalogItem | null;
  /** YYYY-MM-DD. */
  expectedCloseDate: string | null;
  stage: StageRef;
  /** Null: a company the reader cannot see. */
  account: AccountRef | null;
  contact: { id: string; name: string; archived: boolean } | null;
  /** Has a contact the reader cannot see. */
  contactHidden: boolean;
  lostReason: DealLostReason | null;
  lostNote: string | null;
  closedAt: string | null;
  owner: PersonRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: {
    edit: boolean;
    move: boolean;
    reassign: boolean;
    archive: boolean;
    unarchive: boolean;
  };
};

export type DealDetail = DealListItem & {
  createdBy: UserRef;
  /** Set while an accepted quotation owns the price: amount, currency, VAT and billing period are locked. */
  valueFromQuotation: { id: string; number: string; version: number } | null;
};

export type DealBoard = {
  columns: { stage: StageRef; items: DealListItem[]; total: number }[];
};

export type DealStageMove = {
  id: string;
  from: StageRef | null;
  to: StageRef;
  /** Null: the client moved it by accepting online (feature 19b). */
  by: UserRef | null;
  at: string;
};

export type DealSort =
  | "title"
  | "-title"
  | "expectedCloseDate"
  | "-expectedCloseDate"
  | "createdAt"
  | "-createdAt"
  | "updatedAt"
  | "-updatedAt";

export type ListDealsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  stageIds?: string;
  ownerIds?: string;
  accountIds?: string;
  tagIds?: string;
  /** Created between, company dates "YYYY-MM-DD", both ends included. */
  createdFrom?: string;
  createdTo?: string;
  /** Closed between, company dates, both ends included (Plan 26 B). */
  closedFrom?: string;
  closedTo?: string;
  /** Comma-separated `DealLostReason` values (Plan 26 B). */
  lostReasons?: string;
  archived?: boolean;
  sort?: DealSort;
};

export type DealBoardParams = Omit<ListDealsParams, "page">;

/** On update, `undefined` leaves a field unchanged and `null` clears it. */
export type DealFields = {
  title: string;
  /** Decimal string, "12500" or "12500.50". */
  amount: string | null;
  currency: string;
  billingInterval: BillingInterval;
  vatMode: VatMode;
  expectedCloseDate: string | null;
};

/** Catalog link. At most one of the two; on update `null` clears and `undefined` keeps. */
export type DealCatalogLink = {
  serviceId?: string | null;
  packageId?: string | null;
};

export type CreateDealRequest = Partial<Omit<DealFields, "title">> &
  DealCatalogLink & {
  title: string;
  accountId: string;
  primaryContactId?: string | null;
  /** Only with `DEALS.assign`; absent means the person adding the deal. */
  ownerId?: string;
  tagIds?: string[];
  tagNames?: string[];
};

export type UpdateDealRequest = Partial<DealFields> &
  DealCatalogLink & {
  accountId?: string;
  primaryContactId?: string | null;
  tagIds?: string[];
  tagNames?: string[];
};

/** What lead conversion sends to create the deal in the same step. */
export type NewDealRequest = Partial<Omit<DealFields, "title">> &
  DealCatalogLink & {
    title: string;
  };

export type MoveDealStageRequest = {
  stageId: string;
  lostReason?: DealLostReason;
  lostNote?: string | null;
};

export type CurrencyOptions = { default: string; active: string[] };
export type CurrencySettings = CurrencyOptions & { available: string[] };

// Follow-ups (feature 15). Mirrors section 4 of plans/15-follow-ups.md.
export type FollowUpType = "CALL" | "WHATSAPP" | "EMAIL" | "MEETING" | "OTHER";
export type FollowUpStatus = "WAITING" | "OPEN" | "DONE" | "CANCELLED";
export type FollowUpOutcome = "NO_ANSWER" | "REACHED";

export type FollowUpItem = {
  id: string;
  type: FollowUpType;
  /** Null: shown as the type ("Call"). */
  title: string | null;
  /** Later steps of a plan: the date they will really get. */
  dueAt: string;
  allDay: boolean;
  status: FollowUpStatus;
  outcome: FollowUpOutcome | null;
  assignee: PersonRef;
  /** Null: added by the plan. */
  createdBy: UserRef | null;
  closedAt: string | null;
  closedBy: UserRef | null;
  /** Null when the reader may not open the record. */
  record: { entity: ReassignEntity; id: string; name: string } | null;
  recordHidden: boolean;
  plan: { step: number; total: number } | null;
  /** The plan step that comes after finishing this one, if any. */
  upNext: { type: FollowUpType; title: string | null; dueAt: string } | null;
  actions: {
    /** Also finish and cancel. */
    edit: boolean;
    assign: boolean;
    reopen: boolean;
    delete: boolean;
    /** Finishing is logged in Activity. */
    log: boolean;
    /** No answer / Reached them. */
    outcome: boolean;
    planNext: boolean;
  };
};

export type RecordFollowUps = Paginated<FollowUpItem> & {
  /** Leads only, otherwise null. Its steps are not repeated in `items`. */
  plan: {
    running: boolean;
    steps: FollowUpItem[];
    suggestUnreachable: boolean;
    actions: { start: boolean; stop: boolean };
  } | null;
};

export type CompleteResult = {
  followUp: FollowUpItem;
  next: FollowUpItem | null;
  suggestUnreachable: boolean;
};

export type FollowUpView = "DUE" | "UPCOMING" | "DONE" | "ALL";
export type FollowUpSort = "dueAt" | "-dueAt" | "closedAt" | "-closedAt";

export type FollowUpDueFilter = "LATE" | "TODAY" | "OPEN";

export type ListFollowUpsParams = {
  page?: number;
  limit?: number;
  search?: string;
  view?: FollowUpView;
  /** Comma-separated lists. */
  types?: string;
  assigneeIds?: string;
  due?: FollowUpDueFilter;
  /** Due between, company days, both included. */
  dueFrom?: string;
  dueTo?: string;
  sort?: FollowUpSort;
};

export type ListRecordFollowUpsParams = {
  entity: ReassignEntity;
  recordId: string;
  status?: "OPEN" | "CLOSED";
  page?: number;
  limit?: number;
};

export type ListFollowUpAssigneesParams = {
  entity: ReassignEntity;
  recordId: string;
  search?: string;
  limit?: number;
};

/** `date` and `time` are in the company's time zone; no `time` means all day. */
export type FollowUpWhen = {
  date: string;
  time?: string | null;
};

export type CreateFollowUpRequest = FollowUpWhen & {
  entity: ReassignEntity;
  recordId: string;
  type: FollowUpType;
  title?: string;
  assigneeId?: string;
};

/** Only changed fields. `time` only with `date`. */
export type UpdateFollowUpRequest = {
  id: string;
  type?: FollowUpType;
  title?: string | null;
  date?: string;
  time?: string | null;
  assigneeId?: string;
};

export type NextFollowUpRequest = FollowUpWhen & {
  type: FollowUpType;
  title?: string;
};

export type CompleteFollowUpRequest = {
  id: string;
  outcome?: FollowUpOutcome;
  body?: string;
  next?: NextFollowUpRequest;
};

export type FollowUpPlanStartStatus = "ATC" | "CONTACTED";

export type FollowUpPlanStep = {
  day: number;
  type: FollowUpType;
  title: string;
};

export type FollowUpPlanSettings = {
  enabled: boolean;
  startStatuses: FollowUpPlanStartStatus[];
  /** ISO weekdays, 1 Monday to 7 Sunday; only 6 and 7 can be chosen today. */
  daysOff: number[];
  steps: FollowUpPlanStep[];
  updatedAt: string | null;
};

export type ReminderSubject =
  | "FOLLOW_UP_DUE"
  | "QUOTATION_EXPIRY"
  | "QUOTATION_NO_RESPONSE"
  | "PAYMENT_DUE"
  | "PAYMENT_OVERDUE"
  | "SERVICE_DUE"
  | "SERVICE_OVERDUE"
  | "DOCUMENT_REQUEST";
export type ReminderTiming =
  | "DAY_AT_TIME"
  | "BEFORE_TIME"
  | "DAYS_AT_TIME"
  | "DAILY";
export type ReminderChannel = "IN_APP" | "EMAIL";
export type ReminderRecipientRole =
  | "ASSIGNEE"
  | "OWNER"
  | "REPORTING_MANAGER"
  | "ADMINS"
  | "CLIENT_BILLING_CONTACTS"
  | "CLIENT_DOCUMENT_CONTACTS";
export type NotificationKind =
  | "FOLLOW_UP_DUE"
  | "QUOTATION_EXPIRY"
  | "QUOTATION_NO_RESPONSE"
  | "QUOTATION_ACCEPTED"
  | "PAYMENT_RECEIVED"
  | "PROFORMA_ATTENTION"
  | "PAYMENT_DUE"
  | "PAYMENT_OVERDUE"
  | "SERVICE_DUE"
  | "SERVICE_OVERDUE"
  | "DOCUMENT_REQUEST"
  | "NEW_LEAD"
  | "INTEGRATION_ATTENTION"
  | "LEAD_ASSIGNED";

export type ReminderRuleItem = {
  id: string;
  subject: ReminderSubject;
  timing: ReminderTiming;
  /** The only day of DAY_AT_TIME; the first day of DAILY. Null for the other timings. */
  offsetDays: number | null;
  /** The days of DAYS_AT_TIME, sorted, relative to the due date (negative: before). Empty otherwise. */
  offsetDaysList: number[];
  /** "HH:mm", company time. */
  sendTime: string | null;
  minutesBefore: number | null;
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  /** Service subjects only: the catalog services the rule is for. Empty means every service. */
  serviceIds: string[];
  isActive: boolean;
  isDefault: boolean;
  /** The one rule that reminds the client's billing contacts. */
  isClientSchedule: boolean;
  version: number;
  updatedAt: string;
  /** Both are REMINDERS configure. */
  actions: { edit: boolean; delete: boolean };
};

export type ListReminderRulesParams = {
  subject?: ReminderSubject;
  page?: number;
  limit?: number;
};

export type CreateReminderRuleRequest = {
  subject: ReminderSubject;
  timing: ReminderTiming;
  offsetDays?: number;
  offsetDaysList?: number[];
  sendTime?: string;
  minutesBefore?: number;
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  /** Service subjects only; at most 20. */
  serviceIds?: string[];
  isActive?: boolean;
};

export type UpdateReminderRuleRequest = {
  id: string;
  /** The version last read. */
  version: number;
  timing?: ReminderTiming;
  offsetDays?: number;
  offsetDaysList?: number[];
  sendTime?: string;
  minutesBefore?: number;
  channels?: ReminderChannel[];
  recipientRoles?: ReminderRecipientRole[];
  grouped?: boolean;
  serviceIds?: string[];
  isActive?: boolean;
};

export type DeleteReminderRuleRequest = { id: string; version: number };

/** What a kind of reminder accepts; the dialogs offer only this. */
export type ReminderSubjectFacts = {
  subject: ReminderSubject;
  timings: ReminderTiming[];
  /** Staff roles, in display order. */
  recipientRoles: ReminderRecipientRole[];
  hasOwnTime: boolean;
  staffDays: { min: number; max: number };
  /** Null: this kind has no client schedule. */
  clientDays: { min: number; max: number } | null;
  /** This kind can be limited to some catalog services (service subjects). */
  serviceFilter: boolean;
  /** The roles allowed with "Every day". */
  dailyRoles: ReminderRecipientRole[];
  /** The client role of this kind's client schedule, if it has one. */
  clientRole: ReminderRecipientRole | null;
};

export type PeriodProformaSettings = {
  auto: boolean;
  daysBefore: number;
  /** "HH:mm", company time. */
  sendTime: string;
  updatedAt: string | null;
};

export type SavePeriodProformaSettingsRequest = {
  auto: boolean;
  daysBefore: number;
  sendTime: string;
  updatedAt: string | null;
};

export type ClientEmailRow = {
  kind:
    | "PROFORMA"
    | "DUE"
    | "OVERDUE"
    | "DOCUMENT_REQUEST"
    | "DOCUMENT_REMINDER";
  state: "PLANNED" | "SENT" | "SKIPPED" | "NOT_DELIVERED";
  /** The time it was or will be sent. */
  at: string;
  /** How many contacts. Names are never listed. */
  contacts: number;
  /** Staff words: "Paid before the reminder", "No proforma was sent". */
  note: string | null;
};

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export type ListNotificationsParams = { page?: number; limit?: number };

export type UnreadNotifications = {
  count: number;
  /** The newest unread one, for the pop-up message. */
  latest: Pick<NotificationItem, "id" | "title" | "link" | "createdAt"> | null;
};

// Real-time notifications (feature 28c). Mirrors section 4.1 of plans/28c-realtime-notifications.md.
export type PushConfig = {
  /** False when the VAPID variables are not set: push is off on this server. */
  enabled: boolean;
  /** Base64url VAPID public key (applicationServerKey); null when off. */
  publicKey: string | null;
};

export type PushDevice = {
  id: string;
  label: string | null;
  /** sha256 hex of the endpoint; the client hashes its own endpoint to find "this device". */
  endpointHash: string;
  createdAt: string;
  lastSuccessAt: string | null;
  /** failureCount > 0. */
  failing: boolean;
};

export type PushTestResult = { sent: number; removed: number; failed: number };

export type SavePushDeviceRequest = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  label?: string;
};

export type NotificationPreferenceItem = {
  kind: NotificationKind;
  inApp: boolean;
  push: boolean;
  /** True for every kind except LEAD_ASSIGNED: the bell cannot be turned off. */
  inAppLocked: boolean;
};

export type NotificationPreferences = { items: NotificationPreferenceItem[] };

export type UpdateNotificationPreferencesRequest = {
  items: { kind: NotificationKind; inApp: boolean; push: boolean }[];
};

// Socket events (server to client only), namespace /notifications.
export type LiveNotificationNew = { item: NotificationItem; unreadCount: number };
export type LiveNotificationRead = { ids: string[] | null; unreadCount: number };
export type LiveSessionEnded = { reason: "RENEW" | "ENDED" };

// Service catalog (feature 18). Mirrors section 4.3 of plans/18-service-catalog.md.
export type VatMode = "ADDED" | "INCLUDED";

/** All strings with the currency's decimals ("476.19"); never numbers. Worked out by the server. */
export type VatSplit = { net: string; vat: string; total: string };

/** `vatRate` is percent as text ("5.00"). Deals: one line. */
export type VatSplitResult = { vatRate: string; lines: VatSplit[] };

export type CatalogPrice = {
  interval: BillingInterval;
  currency: string;
  /** As typed, two decimals ("1500.00"). */
  amount: string;
  vatMode: VatMode;
  split: VatSplit;
};

export type ServiceItem = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  defaultFrequency: BillingInterval;
  currency: string;
  prices: CatalogPrice[];
  /** Work is due this long after a period ends (plan 24). Both 0: on the last day. */
  dueMonthsAfter: number;
  dueDaysAfter: number;
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: { packages: number; deals: number; quotations: number; proformas: number };
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

export type PackageLine = {
  serviceId: string;
  name: string;
  defaultFrequency: BillingInterval;
  archived: boolean;
  included: boolean;
  note: string | null;
};

export type SeparatePrice = {
  interval: BillingInterval;
  currency: string;
  net: string;
};

export type ServicePackageItem = {
  id: string;
  name: string;
  tagline: string | null;
  currency: string;
  prices: CatalogPrice[];
  services: PackageLine[];
  separatePrices: SeparatePrice[];
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: { deals: number; quotations: number; proformas: number };
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

export type CatalogOption = {
  kind: "SERVICE" | "PACKAGE";
  id: string;
  name: string;
  code: string | null;
  defaultFrequency: BillingInterval | null;
  currency: string;
  prices: CatalogPrice[];
  /** Services: the catalog description (feature 19). */
  description: string | null;
  /** Packages: the contents in package order (feature 19). */
  lines: { name: string; included: boolean; note: string | null }[] | null;
};

export type CatalogOptions = {
  vatRate: string;
  services: CatalogOption[];
  packages: CatalogOption[];
};

export type DealCatalogItem = {
  kind: "SERVICE" | "PACKAGE";
  id: string;
  name: string;
  archived: boolean;
};

export type CatalogPriceInput = {
  interval: BillingInterval;
  amount: string;
  vatMode: VatMode;
};

export type ListCatalogParams = { archived?: boolean };

export type CreateServiceRequest = {
  name: string;
  code?: string | null;
  description?: string | null;
  defaultFrequency: BillingInterval;
  currency?: string;
  prices?: CatalogPriceInput[];
  dueMonthsAfter?: number;
  dueDaysAfter?: number;
};

/** `prices`, when sent, replaces all of them. */
export type UpdateServiceRequest = Partial<CreateServiceRequest> & {
  version: number;
};

export type PackageLineInput = {
  serviceId: string;
  included: boolean;
  note?: string | null;
};

export type CreatePackageRequest = {
  name: string;
  tagline?: string | null;
  currency?: string;
  prices?: CatalogPriceInput[];
  services: PackageLineInput[];
};

/** `services`, when sent, replaces the lines. */
export type UpdatePackageRequest = Partial<CreatePackageRequest> & {
  version: number;
};

export type CatalogVatSplitRequest = {
  currency: string;
  lines: { amount: string; vatMode: VatMode }[];
};

export type DealVatSplitRequest = {
  currency: string;
  amount: string;
  vatMode: VatMode;
};

// Quotations (feature 19). Mirrors sections 4.2 and 4.3 of plans/19-quotations.md.
// Money is always a decimal string; the client never adds, multiplies or rounds it.
export type QuotationStatus =
  | "DRAFT"
  | "SENT"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "SUPERSEDED";

export type QuotationLineTotals = {
  net: string;
  vat: string;
  total: string;
  /** Quantity times unit price, before the discount. */
  gross: string;
};

export type QuotationTotals = {
  /** The rate used, percent as text ("5.00"). */
  vatRate: string;
  /** In request order. */
  lines: QuotationLineTotals[];
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  total: string;
};

export type QuotationIncludeLine = {
  name: string;
  included: boolean;
  note: string | null;
};

export type QuotationLine = {
  id: string;
  kind: "SERVICE" | "PACKAGE" | "CUSTOM";
  catalogId: string | null;
  /** The linked item is archived now (display only). */
  catalogArchived: boolean;
  name: string;
  description: string | null;
  includes: QuotationIncludeLine[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount: string;
  totals: QuotationLineTotals;
};

export type QuotationDealRef = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  accountId: string;
  accountName: string;
  archived: boolean;
  /** The reader may open the deal (DEALS view and scope). */
  canOpen: boolean;
};

export type QuotationListItem = {
  id: string;
  number: string;
  version: number;
  status: QuotationStatus;
  deal: QuotationDealRef;
  currency: string;
  billingInterval: BillingInterval;
  total: string;
  /** YYYY-MM-DD. */
  validUntil: string;
  sentAt: string | null;
  createdAt: string;
  isLatest: boolean;
  /** Set once an online payment is being confirmed or paid in the current mode. */
  payment: { status: "PAID" | "PROCESSING"; testMode: boolean } | null;
};

export type QuotationPerson = { id: string; name: string };

// Online link and e-signature (feature 19b, part A). Mirrors section 4.5 of plans/19b-online-quotation-and-payment.md.
export type QuotationDecisionChannel = "STAFF" | "ONLINE";

export type QuotationOnline = {
  /** The version has a stored document and is SENT or ACCEPTED. */
  available: boolean;
  link: {
    /** Null without QUOTATIONS send. */
    url: string | null;
    createdAt: string;
    firstOpenedAt: string | null;
  } | null;
  signature: {
    name: string;
    jobTitle: string | null;
    signedAt: string;
    ipAddress: string | null;
  } | null;
  signedFile: {
    fileName: string;
    uploadedBy: QuotationPerson;
    uploadedAt: string;
  } | null;
  /** Payments taken through the quotation before feature 20. Newest first; usually empty. */
  payments: DocumentPayment[];
};

export type OnlinePaymentGateway = "OFF" | "TEST" | "LIVE";

export type QuotationPaymentStatus =
  | "OPEN"
  | "PROCESSING"
  | "PAID"
  | "FAILED"
  | "EXPIRED";

export type QuotationPaymentIssue =
  | "AMOUNT_MISMATCH"
  | "DUPLICATE"
  | "DEAL_CLOSED";

/** One payment attempt on a quotation or a proforma (feature 19b, feature 20). Money is a string. */
export type DocumentPayment = {
  id: string;
  status: QuotationPaymentStatus;
  testMode: boolean;
  amount: string;
  currency: string;
  receivedAmount: string | null;
  receivedCurrency: string | null;
  issue: QuotationPaymentIssue | null;
  /** The payment reference at Stripe. */
  reference: string | null;
  createdAt: string;
  paidAt: string | null;
};

/** What /q offers after the client accepts (feature 20, section 4.6). */
export type PublicNextStep =
  | { state: "NONE" }
  | { state: "AFTER_ACCEPT" }
  | { state: "PREPARING" }
  | {
      state: "READY";
      number: string;
      /** YYYY-MM-DD. */
      dueOn: string;
      canPayOnline: boolean;
      testMode: boolean;
    }
  | { state: "CONTACT" }
  | { state: "PROCESSING"; testMode: boolean }
  | { state: "PAID"; testMode: boolean; paidOn: string | null };

export type PublicSeller = {
  name: string;
  email: string | null;
  phone: string | null;
};

export type PublicQuotationLine = {
  name: string;
  description: string | null;
  quantity: string;
  total: string;
};

/** What the client sees on /q. No id of any record is ever in it. */
export type PublicQuotation = PublicQuotationEnded | PublicQuotationShown;

/** Only the number and the seller's contact details are returned. */
export type PublicQuotationEnded = {
  state: "EXPIRED" | "REPLACED" | "CLOSED";
  number: string;
  seller: PublicSeller;
};

export type PublicQuotationShown = {
  state: "OPEN" | "ACCEPTED";
  number: string;
  version: number;
  seller: PublicSeller;
  clientName: string;
  /** YYYY-MM-DD. */
  validUntil: string;
  currency: string;
  billingInterval: BillingInterval;
  lines: PublicQuotationLine[];
  subtotal: string;
  vatRate: string;
  vatAmount: string;
  total: string;
  /** The document shows a package comparison. */
  showsPackages: boolean;
  /** The sentence to tick. Null once accepted. */
  statement: string | null;
  acceptedAt: string | null;
  signedBy: string | null;
  canDownloadSigned: boolean;
  payment: PublicNextStep;
};

export type AcceptPublicQuotationRequest = {
  name: string;
  jobTitle?: string;
  agree: true;
  /** Integers in a 600 x 200 box. */
  strokes: number[][];
};

export type QuotationDetail = QuotationListItem & {
  attentionName: string | null;
  /** The plain terms of a version sent before the templates; null on every other version. */
  terms: string | null;
  /** The template snapshot with this quotation's texts. Null only on versions sent before templates. */
  document: QuotationDocument | null;
  vatRate: string;
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  items: QuotationLine[];
  revisedFromId: string | null;
  createdBy: QuotationPerson;
  sentBy: QuotationPerson | null;
  sentByEmail: boolean | null;
  decidedAt: string | null;
  decidedBy: QuotationPerson | null;
  decisionNote: string | null;
  expiredAt: string | null;
  supersededAt: string | null;
  /** Who decided it: a signed-in person, or the client on the public page. */
  decidedVia: QuotationDecisionChannel | null;
  online: QuotationOnline;
  /** Only while ACCEPTED, else null (feature 20, section 4.6). */
  firstPayment: {
    /** The live first-payment proforma of the deal, whatever it was made from. */
    proforma: {
      /** Null without PROFORMAS view in scope. */
      id: string | null;
      number: string;
      state: ProformaState;
      testMode: boolean;
    } | null;
    /** The automatic job of this quotation. Null: none. */
    automatic: AutoProformaView | null;
  } | null;
  /** A send lease is active. */
  sending: boolean;
  /** For If-Match. */
  updatedAt: string;
  actions: {
    edit: boolean;
    delete: boolean;
    send: boolean;
    markSent: boolean;
    accept: boolean;
    reject: boolean;
    revise: boolean;
    download: boolean;
    changeTemplate: boolean;
    /** Create, replace or turn off the online link. */
    link: boolean;
    /** Add or replace the signed paper copy (accepted by staff only). */
    addSignedCopy: boolean;
  };
};

export type DealQuotations = {
  /** Every version, newest first. */
  items: QuotationListItem[];
  canCreate: boolean;
};

export type QuotationSendContact = {
  id: string;
  name: string;
  email: string;
  isPrimary: boolean;
  isBillingContact: boolean;
};

export type QuotationSendOptions = {
  mailConfigured: boolean;
  contacts: QuotationSendContact[];
  defaultContactIds: string[];
  subject: string;
  message: string;
  senderEmail: string;
  /** The sender may include the online link in the email. */
  canLink: boolean;
};

export type QuotationResetEvery = "YEAR" | "MONTH" | "NEVER";

export type QuotationSettings = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: QuotationResetEvery;
  /** The value the next quotation gets in the current period. */
  nextSequence: number;
  validityDays: number;
  emailSubject: string;
  emailMessage: string;
  /** Preview only ("VAT/2026/12/204"), made with the saved prefix. */
  nextNumber: string;
  updatedAt: string | null;
};

export type SaveQuotationSettingsRequest = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: QuotationResetEvery;
  /** Sent only when raised; it can only go up. */
  nextSequence?: number;
  validityDays: number;
  emailSubject: string;
  emailMessage: string;
  /** The value read; a save after another save is a 409. */
  updatedAt: string | null;
};

export type CompanyLogoInfo = {
  contentType: "image/png" | "image/jpeg";
  byteSize: number;
  width: number;
  height: number;
  uploadedAt: string;
};

export type CompanySettings = {
  legalName: string;
  addressLines: string[];
  trn: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  /** Up to two more numbers, printed in the quotation footer. */
  additionalPhones: string[];
  /** Where privacy requests go; null means the company email is used (feature 28). */
  privacyEmail: string | null;
  /** Percent as text ("5.00"). */
  vatRate: string;
  /** Null when no logo is set. The image comes from GET /settings/company/logo. */
  logo: CompanyLogoInfo | null;
  updatedAt: string | null;
};

export type SaveCompanySettingsRequest = {
  legalName: string;
  addressLines: string[];
  trn: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  additionalPhones: string[];
  privacyEmail: string | null;
  vatRate: string;
  updatedAt: string | null;
};

export type QuotationSort =
  | "number"
  | "-number"
  | "createdAt"
  | "-createdAt"
  | "validUntil"
  | "-validUntil"
  | "sentAt"
  | "-sentAt";

export type ListQuotationsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated statuses and owner ids (at most 6 and 50). */
  statuses?: string;
  ownerIds?: string;
  versions?: "LATEST" | "ALL";
  expiringWithinDays?: number;
  sort?: QuotationSort;
};

/** What the editor sends for one line. A line with `id` keeps its catalog copy; `name` only on custom lines. */
export type QuotationLineInput = {
  id?: string;
  serviceId?: string;
  packageId?: string;
  name?: string;
  description?: string | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount?: string;
};

export type UpdateQuotationRequest = {
  currency?: string;
  billingInterval?: BillingInterval;
  validUntil?: string;
  attentionName?: string | null;
  /** Document fields (feature 19a); null clears. */
  serviceTitle?: string | null;
  contractPeriod?: string | null;
  intro?: TemplateBlock[];
  scope?: TemplateBlock[];
  terms?: TemplateBlock[];
  /** Replaces every line; array order is the line order. */
  items?: QuotationLineInput[];
};

export type PreviewQuotationTotalsRequest = {
  currency: string;
  lines: {
    quantity: string;
    unitPrice: string;
    vatMode: VatMode;
    discount?: string;
  }[];
};

export type SendQuotationRequest = {
  contactIds: string[];
  subject: string;
  message: string;
  copyMe?: boolean;
  /** Default true on the server. */
  includeLink?: boolean;
};

export type DecideQuotationRequest = {
  status: "ACCEPTED" | "REJECTED";
  note?: string;
};

// Quotation templates and brand images (feature 19a). Mirrors section 4.3 of plans/19a-quotation-templates.md.
export type BrandImageKind =
  | "LOGO"
  | "COVER"
  | "WATERMARK"
  | "CLIENT_LOGOS"
  | "FOOTER_STRIP"
  | "QR_CODE";
export type TemplateImageSlot =
  | "cover"
  | "watermark"
  | "clientLogos"
  | "footerStrip"
  | "qrCode";

/** Text with **bold**, ==highlight== and {placeholder} marks; never HTML. */
export type MarkedText = string;

export type TemplateBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: MarkedText }
  | { type: "paragraph"; text: MarkedText }
  | { type: "bullets"; items: MarkedText[] }
  | { type: "numbered"; items: MarkedText[]; start: number }
  | { type: "labelled"; items: { label: string; text: MarkedText }[] }
  | { type: "table"; columns: string[]; rows: MarkedText[][]; numbered: boolean }
  | { type: "pageBreak" };

export type SectionKind =
  | "COVER"
  | "INTRO"
  | "ABOUT"
  | "CLIENTS"
  | "SCOPE"
  | "PRICING"
  | "PACKAGES"
  | "TERMS"
  | "RESPONSIBILITIES"
  | "SIGNATURE"
  | "CUSTOM";

export type TemplateSection = {
  /** A v4 uuid, stable inside the template. */
  id: string;
  kind: SectionKind;
  enabled: boolean;
  /** Null: the kind's default title. "": no heading. */
  title: string | null;
  newPage: boolean;
  blocks: TemplateBlock[];
  /** PACKAGES only, else []. */
  packageIds: string[];
};

export type TemplateContent = {
  schema: 1;
  cover: { submittedToLabel: string; serviceLabel: string };
  defaults: { serviceTitle: string | null; contractPeriod: string | null };
  sections: TemplateSection[];
};

export type BrandImageRef = {
  id: string;
  kind: BrandImageKind;
  name: string;
  contentType: "image/png" | "image/jpeg";
  byteSize: number;
  width: number;
  height: number;
  createdAt: string;
};

export type BrandImageItem = BrandImageRef & {
  usage: { templates: number; quotations: number; proformas: number };
  /** Usage is zero. */
  canDelete: boolean;
};

export type BrandImageUploadKind = Exclude<BrandImageKind, "LOGO">;

export type ListBrandImagesParams = {
  kind: BrandImageUploadKind;
  page?: number;
  limit?: number;
};

export type PricingStyle = "SIMPLE" | "DETAILED";

export type QuotationTemplateListItem = {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  archived: boolean;
  primaryColor: string;
  accentColor: string;
  enabledSections: number;
  usage: { quotations: number };
  updatedAt: string;
};

export type QuotationTemplateDetail = QuotationTemplateListItem & {
  numberPrefix: string | null;
  pricingStyle: PricingStyle;
  content: TemplateContent;
  images: Record<TemplateImageSlot, BrandImageRef | null>;
  createdAt: string;
  actions: { archive: boolean; unarchive: boolean; makeDefault: boolean };
};

export type QuotationTemplateOption = {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
};

export type QuotationTemplateSort =
  | "name"
  | "-name"
  | "updatedAt"
  | "-updatedAt";

export type ListQuotationTemplatesParams = {
  page?: number;
  limit?: number;
  search?: string;
  view?: "ACTIVE" | "ARCHIVED";
  sort?: QuotationTemplateSort;
};

/** Each slot: a brand image id, or null to clear it. */
export type TemplateImagesInput = Partial<Record<TemplateImageSlot, string | null>>;

export type UpdateQuotationTemplateRequest = {
  name?: string;
  description?: string | null;
  numberPrefix?: string | null;
  primaryColor?: string;
  accentColor?: string;
  pricingStyle?: PricingStyle;
  content?: TemplateContent;
  images?: TemplateImagesInput;
};

export type PreviewQuotationTemplateRequest = {
  templateId?: string;
  numberPrefix?: string | null;
  primaryColor: string;
  accentColor: string;
  pricingStyle: PricingStyle;
  content: TemplateContent;
  images: TemplateImagesInput;
};

export type QuotationDocumentSection = {
  kind: SectionKind;
  title: string;
  enabled: boolean;
};

/** What the client gets of a quotation's snapshot. */
export type QuotationDocument = {
  /** The name is "Classic" for drafts converted before templates. */
  template: { id: string | null; name: string; archived: boolean };
  serviceTitle: string | null;
  contractPeriod: string | null;
  /** The section exists and is switched on. */
  editable: { intro: boolean; scope: boolean; terms: boolean };
  intro: TemplateBlock[] | null;
  scope: TemplateBlock[] | null;
  terms: TemplateBlock[] | null;
  sections: QuotationDocumentSection[];
};

// Proforma invoices (feature 20, part A). Mirrors sections 4.1 to 4.5 of plans/20-proforma-invoices.md.
// Money is a decimal string; the client never adds, multiplies or rounds it.
export type PaymentMethod =
  | "BANK_TRANSFER"
  | "CARD"
  | "CASH"
  | "CHEQUE"
  | "OTHER";

export type ProformaState =
  | "DRAFT"
  | "DUE"
  | "OVERDUE"
  | "PROCESSING"
  | "PAID"
  | "CANCELLED";

export type ProformaPurpose = "FIRST_PAYMENT" | "LATER_PERIOD";

export type ProformaListItem = {
  id: string;
  number: string;
  state: ProformaState;
  /** A test payment settled it (Part B). */
  testMode: boolean;
  purpose: ProformaPurpose;
  /** YYYY-MM-DD; null for a first payment. */
  periodStart: string | null;
  periodEnd: string | null;
  billingInterval: BillingInterval;
  currency: string;
  total: string;
  /** Company days, YYYY-MM-DD. */
  dueOn: string;
  paidOn: string | null;
  sentAt: string | null;
  createdAt: string;
  deal: QuotationDealRef;
};

export type ProformaDetail = ProformaListItem & {
  /** For If-Match. */
  updatedAt: string;
  /** A send lease is active. */
  sending: boolean;
  attentionName: string | null;
  note: string | null;
  /** The lines are the accepted quotation's and can't be changed. */
  linesLocked: boolean;
  items: QuotationLine[];
  totals: QuotationTotals;
  quotation: {
    id: string;
    number: string;
    version: number;
    total: string;
    canOpen: boolean;
  } | null;
  /** Null: made by the system after the client accepted online. */
  createdBy: QuotationPerson | null;
  /** Null on a draft, and on one the system issued. */
  sentBy: QuotationPerson | null;
  /** True also when the automatic email went out. */
  sentByEmail: boolean | null;
  /** How the automatic first proforma went. Null when a person made it. */
  automatic: AutoProformaView | null;
  cancelled: { at: string; by: QuotationPerson } | null;
  paidByHand: {
    on: string;
    method: PaymentMethod;
    reference: string | null;
    by: QuotationPerson;
  } | null;
  hasBankDetails: boolean;
  /** What the proforma's billing period holds, when it is joined to one. */
  periodMoney: {
    currency: string;
    total: string;
    paid: string;
    status: BillingCycleStatus;
  } | null;
  /** Set when the first payment is paid or being confirmed through the quotation. */
  paidThrough: { kind: "QUOTATION"; number: string } | null;
  actions: {
    edit: boolean;
    delete: boolean;
    send: boolean;
    markSent: boolean;
    cancel: boolean;
    markPaid: boolean;
    clearPaid: boolean;
    download: boolean;
    /** Make, replace or turn off the online link. */
    link: boolean;
    togglePayment: boolean;
  };
  online: {
    gateway: OnlinePaymentGateway;
    link: {
      /** Null without PROFORMAS send. */
      url: string | null;
      createdAt: string;
      firstOpenedAt: string | null;
      allowPayment: boolean;
    } | null;
    /** False: the amount or currency can't be taken online, whatever the switch says. */
    canPayAmount: boolean;
    /** Newest first. */
    payments: DocumentPayment[];
  };
};

export type AutoProformaView = {
  status: "PENDING" | "DONE" | "NEEDS_ATTENTION";
  /** Staff words for the reason. Null while pending and when all went well. */
  message: string | null;
  emailedAt: string | null;
};

export type DealProformas = {
  /** Newest first. */
  items: ProformaListItem[];
  create: {
    /** False: `reason` says why in words, or null when it is only a missing permission. */
    allowed: boolean;
    reason: string | null;
    source:
      | { kind: "QUOTATION"; number: string; version: number }
      | { kind: "DEAL" };
    billingInterval: BillingInterval;
    currency: string;
    first: { available: boolean; reason: string | null };
    later: {
      available: boolean;
      reason: string | null;
      suggestedStart: string | null;
    };
    /** Company day the first payment arrived. */
    firstPaidOn: string | null;
  };
};

export type ProformaSendOptions = QuotationSendOptions & {
  /** OFF also when this amount or currency can't be taken online. */
  onlinePayment: OnlinePaymentGateway;
  allowPayment: boolean;
};

export type UpdateProformaLinkRequest = { allowPayment: boolean };

export type PublicProformaBank = {
  accountName: string;
  bankName: string;
  iban: string;
  accountNumber: string | null;
  branch: string | null;
  swift: string | null;
};

/** What the client sees on /p. No id of any record is ever in it. */
export type PublicProforma = PublicProformaOpen | PublicProformaEnded;

export type PublicProformaOpen = {
  state: "OPEN";
  number: string;
  seller: PublicSeller;
  clientName: string;
  /** YYYY-MM-DD. */
  issuedOn: string;
  dueOn: string;
  overdue: boolean;
  /** "First month", "1 Jan 2027 to 31 Jan 2027"; null for one-time work. */
  periodText: string | null;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  vatRate: string;
  lines: PublicQuotationLine[];
  /** As frozen in the document. Null: none printed. */
  bank: PublicProformaBank | null;
  payment: {
    state: "OFF" | "READY" | "PROCESSING" | "PAID";
    testMode: boolean;
    paidOn: string | null;
  };
};

export type PublicProformaEnded = {
  state: "CANCELLED" | "CLOSED";
  number: string;
  seller: PublicSeller;
};

export type CompanyBankDetails = {
  accountName: string;
  bankName: string;
  iban: string;
  accountNumber: string | null;
  branch: string | null;
  swift: string | null;
};

export type CompanyBank = {
  bank: CompanyBankDetails | null;
  updatedAt: string | null;
};

export type SaveCompanyBankRequest = {
  /** Null removes the bank details. */
  bank: CompanyBankDetails | null;
  updatedAt: string | null;
};

export type ProformaSettings = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: QuotationResetEvery;
  nextSequence: number;
  dueDays: number;
  emailSubject: string;
  emailMessage: string;
  /** Preview only ("PI-2026-0001"). */
  nextNumber: string;
  updatedAt: string | null;
};

export type SaveProformaSettingsRequest = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: QuotationResetEvery;
  /** Sent only when raised; it can only go up. */
  nextSequence?: number;
  dueDays: number;
  emailSubject: string;
  emailMessage: string;
  updatedAt: string | null;
};

export type ProformaSort =
  | "number"
  | "-number"
  | "createdAt"
  | "-createdAt"
  | "dueOn"
  | "-dueOn"
  | "sentAt"
  | "-sentAt";

export type ListProformasParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated states and owner ids. */
  states?: string;
  ownerIds?: string;
  sort?: ProformaSort;
};

export type CreateProformaRequest = {
  purpose: ProformaPurpose;
  /** Required for a later period, refused for a first payment. */
  periodStart?: string;
};

export type UpdateProformaRequest = {
  periodStart?: string;
  dueOn?: string;
  attentionName?: string | null;
  note?: string | null;
  items?: QuotationLineInput[];
};

export type SendProformaRequest = {
  contactIds: string[];
  subject: string;
  message: string;
  copyMe?: boolean;
  /** Default true on the server. */
  includeLink?: boolean;
  /** Unchanged on the server when omitted. */
  allowPayment?: boolean;
};

export type MarkProformaPaidRequest = {
  paidOn: string;
  method: PaymentMethod;
  reference?: string | null;
};

// Onboarding and engagements (feature 21). Mirrors section 4.4 of plans/21-onboarding-and-engagements.md.
export type ClientStatus = "SETTING_UP" | "ACTIVE" | "PAUSED" | "CHURNED";
export type EngagementStatus = "PENDING" | "ACTIVE" | "PAUSED" | "ENDED";
export type BillingCycleStatus = "UNPAID" | "PARTIAL" | "PAID" | "WAIVED";

export type OnboardingBlocker =
  | "NO_ACCEPTED_QUOTATION"
  | "ALREADY_SET_UP"
  | "DEAL_LOST"
  | "DEAL_ARCHIVED"
  | "COMPANY_ARCHIVED"
  | "NO_CONTACT_ACCESS";

export type OnboardingStart = {
  blocker: OnboardingBlocker | null;
  deal: { id: string; title: string; ownerName: string };
  company: {
    id: string;
    name: string;
    trn: string | null;
    tradeLicenseNumber: string | null;
    phone: string | null;
    website: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    region: string | null;
    postalCode: string | null;
    country: string | null;
    canEdit: boolean;
  };
  quotation: {
    id: string;
    number: string;
    version: number;
    decidedAt: string;
    billingInterval: BillingInterval;
    currency: string;
    vatRate: string;
    netAmount: string;
    vatAmount: string;
    total: string;
  } | null;
  firstPayment: {
    proforma: {
      id: string | null;
      number: string;
      state: ProformaState;
      total: string;
      currency: string;
      joins: boolean;
    } | null;
    received: { number: string | null; on: string | null } | null;
  };
  contacts: {
    id: string;
    name: string;
    email: string | null;
    isPrimary: boolean;
    isBillingContact: boolean;
    quotationRecipient: boolean;
  }[];
  hiddenBillingContacts: number;
  services: {
    serviceId: string;
    name: string;
    frequency: BillingInterval;
    fromPackage: string | null;
  }[];
  defaultStartDate: string;
  startDateRange: { min: string; max: string };
};

export type EngagementSummary = {
  id: string;
  status: EngagementStatus;
  /** When the first money was recorded; null while waiting for it. */
  activatedAt: string | null;
  billingInterval: BillingInterval;
  startDate: string;
  endDate: string | null;
  currency: string;
  amount: string;
  deal: { id: string; title: string };
};

export type DealEngagement = {
  engagement: EngagementSummary | null;
  canStart: boolean;
  blocker: OnboardingBlocker | null;
};

export type EngagementDetail = EngagementSummary & {
  vatRate: string;
  netAmount: string;
  vatAmount: string;
  activatedAt: string | null;
  createdAt: string;
  /** The If-Match version. */
  updatedAt: string;
  createdBy: { id: string; name: string };
  account: { id: string; name: string };
  dealOwner: { id: string; name: string };
  quotation: { id: string; number: string; version: number } | null;
  firstCycle: {
    id: string;
    sequence: number;
    periodStart: string;
    periodEnd: string | null;
    dueDate: string;
    amount: string;
    paidAmount: string;
    status: BillingCycleStatus;
    proforma: { id: string | null; number: string; state: ProformaState } | null;
  };
  firstPaymentReceived: { on: string | null } | null;
  /** A live first proforma that asks for another amount than this setup. */
  firstProformaDiffers: { number: string } | null;
  services: {
    id: string;
    serviceId: string;
    name: string;
    frequency: BillingInterval;
    status: ClientServiceStatus;
    assignee: { id: string; name: string } | null;
  }[];
  billingContacts: { id: string; name: string; email: string | null }[];
  hiddenBillingContacts: number;
  actions: { edit: boolean; cancel: boolean };
};

export type OnboardServiceInput = {
  serviceId: string;
  frequency: BillingInterval;
  assigneeId?: string | null;
};

export type OnboardClientRequest = {
  startDate: string;
  endDate?: string | null;
  billingContactIds: string[];
  services: OnboardServiceInput[];
};

export type UpdateEngagementRequest = Partial<OnboardClientRequest>;

export type ClientListItem = {
  id: string;
  name: string;
  status: ClientStatus;
  owner: { id: string; name: string };
  billing: {
    billingInterval: BillingInterval;
    amount: string;
    currency: string;
    more: number;
  } | null;
  startDate: string | null;
  createdAt: string;
};

export type ClientDetail = {
  id: string;
  name: string;
  status: ClientStatus;
  owner: { id: string; name: string };
  trn: string | null;
  tradeLicenseNumber: string | null;
  phone: string | null;
  website: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  primaryContact: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  } | null;
  billingContacts: { id: string; name: string; email: string | null }[];
  canViewEngagements: boolean;
};

export type ClientSort =
  | "name"
  | "-name"
  | "startDate"
  | "-startDate"
  | "createdAt"
  | "-createdAt";

export type ListClientsParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  statuses?: string;
  ownerIds?: string;
  intervals?: string;
  /** The server takes `sort` and `order` apart; the page keeps one value such as "-name". */
  sort?: "name" | "startDate" | "createdAt";
  order?: "asc" | "desc";
};

// Billing periods, payments and tax invoices (feature 22). Mirrors sections 4.2 and 4.3 of
// plans/22-billing-cycles-and-payments.md. Money is a decimal string; the client never adds,
// multiplies or rounds it, and never sends a total, a status or a paid amount.
export type PaymentSource = "MANUAL" | "PROFORMA_MARK" | "ONLINE";

export type BillingCycleRow = {
  id: string;
  sequence: number;
  periodStart: string;
  /** Null: one-time work. */
  periodEnd: string | null;
  dueDate: string;
  overdue: boolean;
  currency: string;
  amount: string;
  paidAmount: string;
  outstanding: string;
  status: BillingCycleStatus;
  billingInterval: BillingInterval;
  client: { id: string; name: string };
  deal: { id: string; title: string; owner: { id: string; name: string } };
  engagement: { id: string; status: EngagementStatus };
  /** `id` is null without PROFORMAS view. */
  proforma: { id: string | null; number: string; state: ProformaState } | null;
  taxInvoices: { count: number; latestNumber: string | null };
};

export type ReceivablesSummary = {
  byCurrency: {
    currency: string;
    outstanding: string;
    overdue: string;
    dueNext30Days: string;
    periods: number;
  }[];
};

export type PaymentView = {
  id: string;
  source: PaymentSource;
  amount: string;
  currency: string;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  testMode: boolean;
  proforma: { id: string | null; number: string } | null;
  /** Null: recorded by the system. */
  recordedBy: { id: string; name: string } | null;
  hasProof: boolean;
  proofFileName: string | null;
  voided: { on: string; by: { id: string; name: string }; reason: string } | null;
  createdAt: string;
};

export type TaxInvoiceView = {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  /** The total is not the period's amount: a note, never a block. */
  differsFromPeriod: boolean;
  fileName: string;
  size: number;
  uploadedBy: { id: string; name: string };
  createdAt: string;
  sentAt: string | null;
  voided: { on: string; by: { id: string; name: string }; reason: string } | null;
};

export type BillingCycleDetail = BillingCycleRow & {
  netAmount: string;
  vatAmount: string;
  payments: PaymentView[];
  /** Newest first, removed ones included and marked. */
  taxInvoiceList: TaxInvoiceView[];
  actions: {
    recordPayment: boolean;
    attachTaxInvoice: boolean;
    sendTaxInvoice: boolean;
    voidItems: boolean;
    createProforma: boolean;
  };
  proformaBlocksCard: boolean;
  /** A live proforma asks other figures than this period and is not joined. */
  proformaDiffers: { number: string } | null;
  /** Newest first. */
  clientEmails: ClientEmailRow[];
  automaticProforma: AutoProformaView | null;
  /** YYYY-MM-DD: the day payment reminders count from. */
  reminderDueDate: string;
};

export type WaitingPayment = {
  id: string;
  amount: string;
  currency: string;
  paidOn: string;
  source: PaymentSource;
  deal: { id: string; title: string };
  client: { id: string; name: string };
  proforma: { id: string | null; number: string } | null;
  reason: "NOT_SET_UP" | "DOES_NOT_FIT";
};

export type TaxInvoiceSendOptions = {
  contacts: {
    id: string;
    name: string;
    email: string | null;
    isBillingContact: boolean;
  }[];
  defaultContactIds: string[];
  subject: string;
  message: string;
  mailConfigured: boolean;
};

export type BillingCycleSort = "dueDate" | "amount" | "outstanding" | "company";

export type ListBillingCyclesParams = {
  page?: number;
  limit?: number;
  search?: string;
  sort?: BillingCycleSort;
  order?: "asc" | "desc";
  /** Comma-separated lists: any of the values matches. At most 50 each. */
  statuses?: string;
  due?: string;
  accountIds?: string;
  ownerIds?: string;
  intervals?: string;
  taxInvoice?: string;
  /** Comma-separated currency codes (Plan 26 B). */
  currencies?: string;
};

export type ReceivablesSummaryParams = Omit<
  ListBillingCyclesParams,
  "page" | "limit" | "sort" | "order"
>;

export type RecordPaymentRequest = {
  amount: string;
  paidOn: string;
  method: PaymentMethod;
  reference?: string;
  note?: string;
};

export type VoidRequest = { reason: string };

export type AttachPaymentRequest = { billingCycleId: string };

export type SendTaxInvoiceRequest = {
  contactIds: string[];
  subject?: string;
  message?: string;
};

// Client services and service work (feature 24, part A). Mirrors section 4.3 of
// plans/24-client-services-and-service-cycles.md.
export type ServiceCycleStatus =
  | "NOT_STARTED"
  | "WAITING_DOCUMENTS"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "DONE"
  | "SKIPPED";

export type ClientServiceStatus = "WAITING" | "ACTIVE" | "PAUSED" | "ENDED";

/** A column of the board: every status except Skipped. */
export type ServiceBoardStatus = Exclude<ServiceCycleStatus, "SKIPPED">;

export type ServiceDueFilter =
  | "OVERDUE"
  | "NEXT_7_DAYS"
  | "NEXT_30_DAYS"
  | "LATER";

export type ClientServiceItem = {
  id: string;
  /** `name` is null outside the reader's company view scope. */
  client: { id: string; name: string | null };
  service: { id: string; name: string; archived: boolean };
  frequency: BillingInterval;
  status: ClientServiceStatus;
  startDate: string;
  endDate: string | null;
  nextPeriodStart: string | null;
  dueRule: { monthsAfter: number; daysAfter: number; fromCatalog: boolean };
  assignee: PersonRef | null;
  openWork: number;
  nextDue: {
    id: string;
    dueDate: string;
    status: ServiceCycleStatus;
    overdue: boolean;
  } | null;
  startedWorkUntil: string | null;
  /** The If-Match version. */
  updatedAt: string;
  actions: {
    change: boolean;
    assign: boolean;
    pause: boolean;
    resume: boolean;
    end: boolean;
  };
};

export type ServiceWorkCard = {
  id: string;
  status: ServiceCycleStatus;
  periodStart: string;
  periodEnd: string | null;
  frequency: BillingInterval;
  dueDate: string;
  overdue: boolean;
  dueSetByHand: boolean;
  service: { id: string; name: string };
  client: { id: string; name: string | null };
  assignee: PersonRef;
  referenceNumber: string | null;
  hasNote: boolean;
  fileCount: number;
  serviceStatus: ClientServiceStatus;
  /** YYYY-MM-DD: the company date of the open document request, if any. */
  documentsAskedOn: string | null;
  /** The If-Match version. */
  updatedAt: string;
  actions: {
    move: boolean;
    assign: boolean;
    changeDue: boolean;
    /** The person may ask the client for documents about this work now. */
    ask: boolean;
  };
};

export type ServiceBoardColumnData = {
  status: ServiceBoardStatus;
  total: number;
  items: ServiceWorkCard[];
};

export type ServiceBoard = { columns: ServiceBoardColumnData[] };

/** The first email of a document request. NOT_SENT may be sent again. */
export type DocumentRequestEmailState =
  | "SENT"
  | "NOT_SENT"
  | "MAIL_OFF"
  | "NOT_DELIVERED"
  | "MAY_NOT_HAVE_ARRIVED";

export type DocumentRequestView = {
  id: string;
  message: string;
  /** YYYY-MM-DD. */
  sendBy: string | null;
  requestedAt: string;
  requestedBy: UserRef;
  email: {
    state: DocumentRequestEmailState;
    at: string | null;
    contacts: number;
  };
  /** The next planned client email, if any. */
  nextReminderAt: string | null;
  /** Null while the request is open. */
  closedAt: string | null;
  closeReason: "WORK_MOVED" | "STOPPED" | "REPLACED" | null;
  actions: { askAgain: boolean; sendAgain: boolean; stop: boolean };
};

/** Who would be asked for documents now. Null when the reader lacks Send. */
export type DocumentAskTo = {
  count: number;
  /** Only the names the reader may see; otherwise empty. */
  names: string[];
  /** False: the main contact is used because nobody is marked. */
  documentsContacts: boolean;
};

export type AskForDocumentsRequest = {
  message: string;
  /** YYYY-MM-DD. */
  sendBy?: string | null;
};

export type ServiceWorkDetail = ServiceWorkCard & {
  documentRequest: DocumentRequestView | null;
  /** Newest first. */
  clientEmails: ClientEmailRow[];
  askTo: DocumentAskTo | null;
  clientServiceId: string;
  completedOn: string | null;
  completedBy: { id: string; name: string } | null;
  skipReason: string | null;
  note: string | null;
  statusChangedAt: string;
  createdAt: string;
};

export type ServiceWorkSummary = {
  overdue: number;
  dueNext7Days: number;
  open: number;
  /** Null unless the reader has Client services Assign at Company scope. */
  servicesWithoutAssignee: number | null;
};

export type ServiceWorkHistoryAction =
  | "STATUS_CHANGED"
  | "UPDATED"
  | "ASSIGNED"
  | "DUE_CHANGED"
  | "DOCUMENTS_REQUESTED"
  | "DOCUMENTS_STOPPED";

/** One step in a piece of work's history. Never the note's text. */
export type ServiceWorkHistoryItem = {
  id: string;
  action: ServiceWorkHistoryAction;
  at: string;
  actor: UserRef | null;
  fromStatus: ServiceCycleStatus | null;
  toStatus: ServiceCycleStatus | null;
  completedOn: string | null;
  referenceNumber: string | null;
  skipReason: string | null;
  /** UPDATED: the note was changed. */
  noteChanged: boolean;
  fromAssignee: UserRef | null;
  toAssignee: UserRef | null;
  fromDue: string | null;
  toDue: string | null;
  /** DUE_CHANGED: why. */
  reason: string | null;
};

export type ServiceWorkHistory = {
  items: ServiceWorkHistoryItem[];
  nextCursor: string | null;
};

export type ClientServiceSort = "service" | "nextDue" | "createdAt";

export type ListClientServicesParams = {
  page?: number;
  limit?: number;
  /** Comma lists, at most 50 values each. `assigneeIds` may hold the word "none". */
  accountIds?: string;
  statuses?: string;
  assigneeIds?: string;
  serviceIds?: string;
  sort?: ClientServiceSort;
  order?: "asc" | "desc";
};

export type ServiceCycleSort =
  | "dueDate"
  | "periodStart"
  | "client"
  | "service"
  | "updatedAt";

/** The filters the list, the board and the summary share. */
export type ServiceWorkFilterParams = {
  search?: string;
  due?: string;
  assigneeIds?: string;
  serviceIds?: string;
  accountIds?: string;
  /** Due between, company dates "YYYY-MM-DD", both ends included, any status (Plan 26 B). */
  dueFrom?: string;
  dueTo?: string;
  /** Comma-separated `ServiceOutcome` values (Plan 26 B). */
  outcomes?: string;
};

export type ListServiceCyclesParams = ServiceWorkFilterParams & {
  page?: number;
  limit?: number;
  statuses?: string;
  clientServiceIds?: string;
  sort?: ServiceCycleSort;
  order?: "asc" | "desc";
};

export type ServiceBoardParams = ServiceWorkFilterParams & { limit?: number };

export type AddClientServiceRequest = {
  accountId: string;
  serviceId: string;
  frequency: BillingInterval;
  startDate: string;
  assigneeId: string;
  dueMonthsAfter?: number;
  dueDaysAfter?: number;
};

export type UpdateClientServiceRequest = {
  frequency?: BillingInterval;
  applyFrom?: string;
  /** Null: back to the catalog rule. Send both or neither. */
  dueMonthsAfter?: number | null;
  dueDaysAfter?: number | null;
};

export type AssignClientServiceRequest = {
  assigneeId: string;
  moveOpenWork: boolean;
};

export type ResumeClientServiceRequest = { continueFrom: string };
export type EndClientServiceRequest = { endDate: string };

export type MoveServiceCycleRequest = {
  status: ServiceCycleStatus;
  /** Done only. */
  completedOn?: string;
  referenceNumber?: string;
  /** Skipped only. */
  skipReason?: string;
};

export type UpdateServiceCycleRequest = {
  note?: string | null;
  referenceNumber?: string | null;
};

export type ChangeServiceDueRequest = { dueDate: string; reason: string };

// Dashboard (feature 26, Part A2). Mirrors sections 4.1 and A2.4 of plans/26-dashboard-and-reports.md
// and server/src/dashboard/dashboard.types.ts. Money is a decimal string; the client never adds it.
/** A section's reach: the reader's Own / Team / Company scope on what it counts. */
export type DashboardReach = PermissionScope;

export type DashboardMoneyByInterval = {
  currency: string;
  billingInterval: BillingInterval;
  /** Sum of the deals' net amounts. */
  value: string;
  /** Sum of net amount x stage probability / 100, rounded once per line. */
  weighted: string;
  deals: number;
};

export type DashboardStageSummary = {
  stage: {
    id: string;
    name: string;
    probability: number;
    awaitingPayment: boolean;
  };
  deals: number;
  withoutAmount: number;
  byCurrency: DashboardMoneyByInterval[];
};

export type DashboardMoneyReceivedLine = {
  currency: string;
  thisMonth: string;
  payments: number;
  lastMonthToDate: string;
  /** Whole percent; null when last month to date is 0. */
  changePercent: number | null;
};

export type DashboardFollowUpRow = {
  id: string;
  type: FollowUpType;
  title: string | null;
  dueAt: string;
  allDay: boolean;
  late: boolean;
  /** Null when the record is hidden from the reader. */
  record: { entity: ReassignEntity; id: string; name: string } | null;
};

export type DashboardWorkRow = {
  id: string;
  status: ServiceCycleStatus;
  dueDate: string;
  late: boolean;
  periodStart: string;
  periodEnd: string | null;
  frequency: BillingInterval;
  service: { id: string; name: string };
  client: { id: string; name: string | null };
};

export type DashboardLeadRow = {
  id: string;
  name: string;
  createdAt: string;
  source: { id: string; name: string } | null;
};

export type DashboardBillRow = {
  id: string;
  dueDate: string;
  status: BillingCycleStatus;
  currency: string;
  outstanding: string;
  client: { id: string; name: string | null };
};

export type DashboardRows<T> = { items: T[]; total: number };

/** Every section is null when the reader may not see the list behind it. */
export type Dashboard = {
  today: string;
  monthStart: string;
  lastMonthStart: string;
  lastMonthEnd: string;
  lastMonthSameDay: string;
  companyCurrency: string;
  me: { id: string };
  myWork: {
    followUps: { dueToday: number; late: number } | null;
    serviceWork: { late: number; dueNext7Days: number } | null;
    quotations: { awaitingAnswer: number; expiringNext7Days: number } | null;
    deals: {
      awaitingPayment: number;
      open: number;
      /** Null when the company has no Awaiting Payment stage. */
      awaitingPaymentStageId: string | null;
      openStageIds: string[];
    } | null;
    leads: {
      notContacted: number;
      followUpLate: number;
      followUpToday: number;
    } | null;
  };
  myRows: {
    followUps: DashboardRows<DashboardFollowUpRow> | null;
    work: DashboardRows<DashboardWorkRow> | null;
    newLeads: DashboardRows<DashboardLeadRow> | null;
  };
  overview: {
    leads: {
      reach: DashboardReach;
      addedThisMonth: number;
      addedLastMonth: number;
      addedLastMonthToDate: number;
      notContacted: number;
    } | null;
    pipeline: {
      reach: DashboardReach;
      openDeals: number;
      withoutAmount: number;
      byCurrency: DashboardMoneyByInterval[];
      openStageIds: string[];
      /** Deals created this month and in the same days of last month (the Open deals card caption). */
      createdThisMonth: number;
      createdLastMonthToDate: number;
      byStage: DashboardStageSummary[];
      wonStageId: string | null;
    } | null;
    receivables: {
      reach: DashboardReach;
      byCurrency: (ReceivablesSummary["byCurrency"][number] & {
        latePeriods: number;
      })[];
    } | null;
    serviceWork: {
      reach: DashboardReach;
      late: number;
      dueNext7Days: number;
      open: number;
      servicesWithoutAssignee: number | null;
      states: {
        late: number;
        waitingDocuments: number;
        inProgress: number;
        notStarted: number;
      };
      waitingDocumentsAll: number;
    } | null;
    clients: { reach: DashboardReach; active: number; settingUp: number } | null;
    followUps: {
      reach: DashboardReach;
      dueToday: number;
      late: number;
    } | null;
    quotations: {
      reach: DashboardReach;
      awaitingAnswer: number;
      expiringNext7Days: number;
    } | null;
    proformas: { reach: DashboardReach; drafts: number } | null;
    waitingPayments: { reach: DashboardReach; count: number } | null;
    moneyReceived: {
      reach: DashboardReach;
      byCurrency: DashboardMoneyReceivedLine[];
    } | null;
  };
  comingUp: { bills: DashboardRows<DashboardBillRow> | null };
};

export type DashboardMoneyCell = {
  currency: string;
  received: string;
  payments: number;
  invoicedNet: string;
  invoicedVat: string;
  invoicedTotal: string;
  invoices: number;
};

/** `GET /dashboard/money`: null without Billing and Deals view. */
export type DashboardMoney = {
  reach: DashboardReach;
  from: string;
  to: string;
  currencies: string[];
  /** Exactly 12, oldest first; every month has one cell per currency. */
  months: { month: string; byCurrency: DashboardMoneyCell[] }[];
  testPaymentsLeftOut: number;
  /** Server-made sums for the 6 and 12 month ranges, per currency. Nothing is added in the client. */
  totals: {
    months: 6 | 12;
    byCurrency: { currency: string; received: string; invoiced: string }[];
  }[];
};

export type DashboardFunnelPeriod = "THIS_MONTH" | "LAST_MONTH" | "LAST_3_MONTHS";

/** `GET /dashboard/leads?period=`: null without Leads view. */
export type DashboardFunnel = {
  reach: DashboardReach;
  period: DashboardFunnelPeriod;
  from: string;
  to: string;
  funnel: {
    added: number;
    contacted: number;
    qualified: number;
    converted: number;
    /** Null without Deals view. */
    won: number | null;
  };
  alsoCounted: {
    stillNew: number;
    attempted: number;
    unqualified: number;
    junk: number;
  };
  wonStageId: string | null;
};

/** `GET /payments`: money received, newest first. */
export type PaymentListRow = {
  id: string;
  paidOn: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  source: PaymentSource;
  client: { id: string; name: string | null };
  deal: { id: string; title: string; owner: { id: string; name: string } };
  /** Null while waiting for the setup. */
  billingCycleId: string | null;
  proforma: { id: string; number: string } | null;
};

export type PaymentFilterParams = {
  paidFrom?: string;
  paidTo?: string;
  /** Comma-separated currency codes. */
  currencies?: string;
  /** Comma-separated deal owner ids. */
  ownerIds?: string;
  /** Comma-separated company ids. */
  accountIds?: string;
};
export type ListPaymentsParams = PaymentFilterParams & {
  page?: number;
  limit?: number;
};
export type PaymentsSummary = {
  byCurrency: { currency: string; amount: string; payments: number }[];
};

/** A range of company days, both included. */
export type DashboardRange = { from: string; to: string };

export type DashboardStaffCounts = {
  received: number;
  new: number;
  atc: number;
  contacted: number;
  qualified: number;
  converted: number;
  /** Unqualified and junk together. */
  closed: number;
};

/** `GET /dashboard/leads-by-owner?from=&to=`: null for readers whose leads reach is Own. */
export type DashboardLeadsByOwner = {
  from: string;
  to: string;
  reach: "TEAM" | "COMPANY";
  rows: ({
    owner: { id: string; name: string; active: boolean };
  } & DashboardStaffCounts)[];
  totals: DashboardStaffCounts;
} | null;

export type DashboardLeadSourcePeriod = "THIS_MONTH" | "LAST_MONTH" | "LAST_3_MONTHS";

/** `GET /dashboard/lead-sources?period=`: null without Leads view. */
export type DashboardLeadSources = {
  period: DashboardLeadSourcePeriod;
  from: string;
  to: string;
  reach: DashboardReach;
  rows: { source: { id: string; name: string } | null; count: number }[];
  others: number;
  total: number;
} | null;

/** `GET /dashboard/follow-ups-by-owner?from=&to=`: follow-ups due in the range; null for Own-scope readers. */
export type DashboardFollowUpsCounts = {
  due: number;
  done: number;
  open: number;
  late: number;
};
export type DashboardFollowUpsByOwner = {
  reach: "TEAM" | "COMPANY";
  from: string;
  to: string;
  rows: ({
    assignee: { id: string; name: string; active: boolean };
  } & DashboardFollowUpsCounts)[];
  totals: DashboardFollowUpsCounts;
} | null;

export type DashboardRankPeriod = "THIS_QUARTER" | "THIS_YEAR";

/** `GET /dashboard/top-clients?period=`: null without Billing and Deals view. */
export type DashboardTopClients = {
  period: DashboardRankPeriod;
  from: string;
  to: string;
  companyCurrency: string;
  byCurrency: {
    currency: string;
    rows: {
      account: { id: string; name: string };
      amount: string;
      payments: number;
    }[];
  }[];
} | null;

/** `GET /dashboard/top-staff?period=`: null without Billing and Deals view. */
export type DashboardTopStaff = {
  period: DashboardRankPeriod;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  byCurrency: {
    currency: string;
    rows: {
      owner: { id: string; name: string; active: boolean };
      amount: string;
      previous: string;
      changePercent: number | null;
    }[];
  }[];
} | null;

// Reports (feature 26, Part B). Mirrors section B.4.2 of plans/26-dashboard-and-reports.md and
// server/src/reports/reports.types.ts. Money is a decimal string; the client never adds it.
export type ReportPersonRef = { id: string; name: string; active: boolean };

/** How the page builds list links so each list total equals the figure (B.5.3). */
export type ReportLinks = {
  /** Owner (or assignee) ids every link must carry; null means no extra owner filter. */
  ownerIds: string[] | null;
  /** False only when the ids would be more than 50: figures are then shown without links. */
  exact: boolean;
};

export type ReportBase = {
  from: string;
  to: string;
  today: string;
  companyCurrency: string;
};

export type ReportFunnelCounts = DashboardFunnel["funnel"];
export type ReportAlsoCounted = DashboardFunnel["alsoCounted"];

export type ReportLeadStaffRow = {
  owner: ReportPersonRef;
  received: number;
  new: number;
  atc: number;
  contacted: number;
  qualified: number;
  converted: number;
  closed: number;
  /** Null without Deals view. */
  won: number | null;
};

export type ReportMoneyLine = {
  currency: string;
  billingInterval: BillingInterval;
  value: string;
};

export type SalesReport = ReportBase & {
  leads: {
    reach: DashboardReach;
    links: ReportLinks;
    funnel: ReportFunnelCounts;
    alsoCounted: ReportAlsoCounted;
    byOwner: ReportLeadStaffRow[];
    ownerTotals: Omit<ReportLeadStaffRow, "owner">;
    bySource: {
      source: { id: string; name: string } | null;
      received: number;
      converted: number;
      won: number | null;
    }[];
  } | null;
  closedDeals: {
    reach: DashboardReach;
    links: ReportLinks;
    wonStageId: string | null;
    lostStageId: string | null;
    won: {
      deals: number;
      withoutAmount: number;
      byCurrency: (ReportMoneyLine & { deals: number })[];
    };
    lost: {
      deals: number;
      byReason: { reason: DealLostReason | null; deals: number }[];
    };
    /** Whole percent of won out of won plus lost; null when both are 0. */
    winRate: number | null;
    byOwner: {
      owner: ReportPersonRef;
      won: number;
      lost: number;
      wonByCurrency: ReportMoneyLine[];
    }[];
  } | null;
  openDeals: {
    reach: DashboardReach;
    links: ReportLinks;
    openDeals: number;
    withoutAmount: number;
    byCurrency: DashboardMoneyByInterval[];
    openStageIds: string[];
    awaitingPaymentStageId: string | null;
    byStage: DashboardStageSummary[];
  } | null;
};

export type ReportMoneyMonth = {
  month: string;
  byCurrency: DashboardMoneyCell[];
};
export type ReportClientRank = NonNullable<DashboardTopClients>["byCurrency"][number];
export type ReportStaffRank = NonNullable<DashboardTopStaff>["byCurrency"][number];

export type AgeingBucket =
  | "NOT_DUE"
  | "LATE_1_30"
  | "LATE_31_60"
  | "LATE_61_90"
  | "LATE_OVER_90";

export type MoneyReport = ReportBase & {
  reach: DashboardReach;
  links: ReportLinks;
  currencies: string[];
  months: ReportMoneyMonth[];
  totals: DashboardMoneyCell[];
  testPaymentsLeftOut: number;
  topClients: ReportClientRank[];
  topStaff: {
    previousFrom: string;
    previousTo: string;
    byCurrency: ReportStaffRank[];
  };
  receivables: {
    byCurrency: {
      currency: string;
      outstanding: string;
      late: string;
      periods: number;
      latePeriods: number;
      buckets: { bucket: AgeingBucket; amount: string; periods: number }[];
    }[];
    topOwing: {
      currency: string;
      rows: {
        client: { id: string; name: string | null };
        outstanding: string;
        late: string;
        oldestLateDueDate: string | null;
        periods: number;
      }[];
    }[];
  };
};

export type ServiceOutcome =
  | "ON_TIME"
  | "DONE_LATE"
  | "SKIPPED"
  | "OPEN"
  | "LATE_NOW";

export type ServiceOutcomeCounts = {
  due: number;
  onTime: number;
  doneLate: number;
  skipped: number;
  open: number;
  lateNow: number;
  /** Whole percent; null when nothing was finished, done late or late now. */
  onTimeRate: number | null;
};

export type ServiceWorkReport = ReportBase & {
  reach: DashboardReach;
  links: ReportLinks;
  totals: ServiceOutcomeCounts;
  months: ({ month: string } & ServiceOutcomeCounts)[];
  byService: ({ service: { id: string; name: string } } & ServiceOutcomeCounts)[];
  byPerson: ({ person: ReportPersonRef } & ServiceOutcomeCounts)[];
};

export type ReportPeriodArgs = { from: string; to: string };
export type SalesReportArgs = ReportPeriodArgs & {
  /** Comma-separated ids. */
  ownerIds?: string;
  sourceIds?: string;
};
export type MoneyReportArgs = ReportPeriodArgs & { ownerIds?: string };
export type ServiceWorkReportArgs = ReportPeriodArgs & {
  assigneeIds?: string;
  serviceIds?: string;
};

/** `GET /tax-invoices`: live tax invoices, newest first. */
export type TaxInvoiceListRow = {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
  client: { id: string; name: string | null };
  deal: {
    id: string;
    title: string;
    owner: { id: string; name: string; active?: boolean };
  };
  billingCycleId: string;
};

export type TaxInvoiceFilterParams = {
  issuedFrom?: string;
  issuedTo?: string;
  /** Comma-separated currency codes. */
  currencies?: string;
  /** Comma-separated deal owner ids. */
  ownerIds?: string;
  /** Comma-separated company ids. */
  accountIds?: string;
};
export type ListTaxInvoicesParams = TaxInvoiceFilterParams & {
  page?: number;
  limit?: number;
};
export type TaxInvoicesSummary = {
  byCurrency: {
    currency: string;
    net: string;
    vat: string;
    total: string;
    invoices: number;
  }[];
};

// ---------------------------------------------------------------------------
// Global search (feature 27, part A)
// ---------------------------------------------------------------------------

export type SearchKind =
  | "LEAD"
  | "ACCOUNT"
  | "CONTACT"
  | "DEAL"
  | "QUOTATION"
  | "PROFORMA";

type SearchHitBase = {
  id: string;
  title: string;
  subtitle: string | null;
  detail: string | null;
  archived: false;
};

export type SearchHit =
  | (SearchHitBase & { kind: "LEAD"; status: LeadStatus })
  | (SearchHitBase & { kind: "ACCOUNT"; status: AccountStatus })
  | (SearchHitBase & { kind: "CONTACT"; status: null })
  | (SearchHitBase & {
      kind: "DEAL";
      status: { name: string; type: PipelineStageType };
    })
  | (SearchHitBase & { kind: "QUOTATION"; status: QuotationStatus })
  | (SearchHitBase & { kind: "PROFORMA"; status: ProformaState });

export type SearchGroup = {
  kind: SearchKind;
  items: SearchHit[];
  more: boolean;
};

export type SearchResult = { q: string; groups: SearchGroup[] };

// ---------------------------------------------------------------------------
// Export (feature 27, part B). Mirrors B2.1 to B2.3 of plans/27-search-import-export-audit.md.
// ---------------------------------------------------------------------------

export type ExportFormat = "csv" | "xlsx";

export type ExportColumnType =
  | "text"
  | "number"
  | "money"
  | "date"
  | "datetime"
  | "enum"
  | "phone"
  | "email";

export type ExportColumnInfo = {
  key: string;
  label: string;
  type: ExportColumnType;
  defaultOn: boolean;
  /** Money columns: the column that always comes with it. */
  currencyKey: string | null;
};

export type ExportCount = {
  rows: number;
  /** The most rows one file may hold. */
  max: number;
  /** In registry order. */
  columns: ExportColumnInfo[];
};

/** What a list's own filters, search and sort send, without the page. */
export type ExportListParams<P> = Omit<P, "page" | "limit">;

/** `GET /<list>/export/count`: the list's filters, plus the ticked ids on lists with selection. */
export type ExportCountParams<P> = ExportListParams<P> & { ids?: string };

/** `GET /<list>/export`: lists and ids are comma-joined. */
export type ExportParams<P> = ExportListParams<P> & {
  format: ExportFormat;
  columns?: string;
  ids?: string;
};

/** A downloaded file: an object URL the caller revokes, and the server's file name when it sent one. */
export type ExportedFile = { url: string; fileName: string | null };

export type ReportExportTab = "sales" | "money" | "service-work";

/** `GET /reports/<tab>/export/count`: one table of a report tab, with the page's own period and people. */
export type ReportTableCountArgs = SalesReportArgs &
  MoneyReportArgs &
  ServiceWorkReportArgs & { tab: ReportExportTab; table: string };

export type ReportTableExportArgs = ReportTableCountArgs & {
  format: ExportFormat;
  columns?: string;
};

// ---------------------------------------------------------------------------
// Import (feature 27, part C). Mirrors section 4 Part C and C2.2 of plans/27-search-import-export-audit.md.
// ---------------------------------------------------------------------------

export type ImportEntity = "LEADS" | "ACCOUNTS" | "CONTACTS";

/** The path segment of `/imports/<entity>`. */
export type ImportTarget = "leads" | "accounts" | "contacts";

export type ImportStatus =
  | "PREVIEWED"
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED";

export type ImportFailure =
  | "IMPORTER_INACTIVE"
  | "PERMISSION_LOST"
  | "FILE_MISSING"
  | "UNEXPECTED";

export type ImportFileFormat = "CSV" | "XLSX";

export type ImportDuplicates = "SKIP" | "IMPORT";

export type ImportRowError = {
  /** 1-based data row; the header is row 0. */
  row: number;
  /** The heading as in the file. */
  column: string | null;
  kind: "ERROR" | "DUPLICATE";
  /** Never a cell value. */
  message: string;
};

export type ImportJobListItem = {
  id: string;
  entity: ImportEntity;
  status: ImportStatus;
  fileName: string;
  format: ImportFileFormat;
  createdBy: { id: string; name: string; active: boolean };
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  totalRows: number;
  insertedCount: number;
  skippedCount: number;
  failedCount: number;
};

export type ImportJobView = ImportJobListItem & {
  readyRows: number;
  duplicateRows: number;
  errorRows: number;
  processedRows: number;
  /** `label` null: the column is ignored. */
  columns: { header: string; field: string | null; label: string | null }[];
  options: {
    defaultSource: { id: string; name: string } | null;
    owner: { id: string; name: string } | null;
    duplicates: ImportDuplicates;
  };
  errors: ImportRowError[];
  errorsTruncated: boolean;
  failure: ImportFailure | null;
  expiresAt: string;
  actions: { start: boolean; cancel: boolean };
};

export type CheckImportRequest = {
  entity: ImportTarget;
  file: File;
  defaultSourceId?: string;
  ownerId?: string;
  duplicates?: ImportDuplicates;
  /** From `registerUploadProgress`. */
  progressKey?: string;
};

export type ListImportsParams = {
  page?: number;
  limit?: number;
  /** Comma-joined. */
  entities?: string;
  statuses?: string;
  createdByIds?: string;
};

export type ImportTemplateRequest = {
  entity: ImportTarget;
  format: ExportFormat;
};

/** Audit log viewer (feature 27, part D). Mirrors `server/src/audit/`. */
export type AuditEntity =
  | "ACCOUNT"
  | "CONTACT"
  | "USER"
  | "TEAM"
  | "ROLE"
  | "LEAD_SOURCE"
  | "TAG"
  | "LEAD"
  | "PIPELINE_STAGE"
  | "DEAL"
  | "SETTING"
  | "FOLLOW_UP"
  | "REMINDER_RULE"
  | "SERVICE"
  | "SERVICE_PACKAGE"
  | "QUOTATION"
  | "QUOTATION_TEMPLATE"
  | "BRAND_IMAGE"
  | "PROFORMA"
  | "ENGAGEMENT"
  | "PAYMENT"
  | "TAX_INVOICE"
  | "CLIENT_SERVICE"
  | "SERVICE_CYCLE"
  | "DATA_EXPORT"
  | "IMPORT_JOB"
  | "META_CONNECTION"
  | "META_PAGE"
  | "META_FORM"
  | "META_LEAD_EVENT";

export type AuditKind =
  | "CREATED"
  | "CHANGED"
  | "REMOVED"
  | "RESTORED"
  | "REASSIGNED"
  | "SENT"
  | "OPENED"
  | "MONEY"
  | "EXPORTED"
  | "IMPORTED"
  | "ACCESS";

export type AuditValue =
  | string
  | number
  | boolean
  | string[]
  | null
  | { json: string };

export type AuditChange = { field: string; from: AuditValue; to: AuditValue };

export type AuditPerson = { id: string; name: string; active: boolean };

export type AuditLogItem = {
  id: string;
  at: string;
  /** Null means System (a job, or a signed-out password reset). */
  actor: AuditPerson | null;
  action: string;
  kind: AuditKind;
  entity: AuditEntity;
  entityId: string;
  changes: AuditChange[];
};

export type AuditLogPage = Paginated<AuditLogItem> & {
  people: Record<string, { name: string; active: boolean }>;
};

export type ListAuditLogParams = {
  page?: number;
  limit?: number;
  /** Company dates, inclusive. */
  from?: string;
  to?: string;
  /** Comma-joined user ids and the word `system`. */
  actorIds?: string;
  entities?: string;
  kinds?: string;
  entityId?: string;
};

// Meta lead ads (feature 28, part A). Mirrors section 4.1 of plans/28-meta-lead-ads.md.
export type MetaProblem =
  | "TOKEN_INVALID"
  | "PERMISSIONS_MISSING"
  | "APP_REMOVED"
  | "LEADS_ACCESS_DENIED"
  | "DATA_ACCESS_EXPIRED";

export type MetaFieldTarget =
  | "NAME"
  | "FIRST_NAME"
  | "LAST_NAME"
  | "EMAIL"
  | "PHONE"
  | "COMPANY_NAME"
  | "JOB_TITLE"
  | "REQUIREMENT"
  | "IGNORE";

export type MetaIgnoreReason =
  | "FORM_OFF"
  | "PAGE_OFF"
  | "DISCONNECTED"
  | "DELETED_AT_META";

export type MetaEventStatus = "PENDING" | "DONE" | "IGNORED" | "FAILED";

export type MetaQuestion = { key: string; label: string; type: string };
export type MetaFieldMapItem = { key: string; target: MetaFieldTarget };

export type MetaFormProblem =
  | "NO_HOLDING_PERSON"
  | "HOLDING_PERSON_CANNOT_OWN"
  | "SOURCE_INACTIVE"
  | "FORM_NOT_ACTIVE_AT_META";

export type MetaFormItem = {
  id: string;
  metaFormId: string;
  name: string;
  metaStatus: string;
  enabled: boolean;
  source: LeadSourceOption | null;
  holdingOwner: UserRef | null;
  questions: MetaQuestion[];
  fieldMap: MetaFieldMapItem[];
  leadsAdded: number;
  lastLeadAt: string | null;
  /** Fetch missed leads comes with part B. */
  backfill: {
    status: "RUNNING" | "DONE" | "FAILED" | "CANCELLED";
    since: string;
    found: number;
    startedBy: UserRef | null;
    finishedAt: string | null;
  } | null;
  problems: MetaFormProblem[];
};

export type MetaPageItem = {
  id: string;
  metaPageId: string;
  name: string;
  businessName: string | null;
  available: boolean;
  selected: boolean;
  subscribed: boolean;
  subscribeError: string | null;
  formsRefreshedAt: string | null;
  forms: MetaFormItem[];
};

export type MetaIntegrationState = {
  configured: boolean;
  status: "NOT_CONNECTED" | "CONNECTED" | "NEEDS_RECONNECT" | "DISCONNECTED";
  problem: MetaProblem | null;
  missingPermissions: string[];
  facebookUserName: string | null;
  connectedBy: UserRef | null;
  connectedAt: string | null;
  dataAccessExpiresAt: string | null;
  fallbackOwner: UserRef | null;
  lastWebhookAt: string | null;
  counts: { waiting: number; failed: number; addedLast7Days: number };
  pages: MetaPageItem[];
};

export type MetaEventItem = {
  id: string;
  receivedAt: string;
  via: "WEBHOOK" | "BACKFILL" | "RETRY";
  status: MetaEventStatus;
  ignoredReason: MetaIgnoreReason | null;
  errorText: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  form: { id: string; name: string } | null;
  pageName: string | null;
  platform: "fb" | "ig" | null;
  isTest: boolean;
  lead: { id: string; name: string } | null;
  leadHidden: boolean;
  canRetry: boolean;
};

export type ListMetaEventsParams = {
  page?: number;
  limit?: number;
  /** Comma-separated `MetaEventStatus` values. */
  statuses?: string;
  /** Comma-separated form ids. */
  formIds?: string;
};

export type FinishMetaConnectRequest = { code: string; state: string };

export type UpdateMetaFormRequest = {
  enabled: boolean;
  sourceId: string | null;
  holdingOwnerId: string | null;
  fieldMap: MetaFieldMapItem[];
};

export type MetaDeletionStatus = {
  receivedAt: string;
  completedAt: string | null;
};

/** `GET /public/legal-entity`: the only firm details the legal pages show. */
export type LegalEntity = {
  legalName: string;
  addressLines: string[];
  email: string | null;
  privacyEmail: string | null;
  phone: string | null;
  website: string | null;
};
