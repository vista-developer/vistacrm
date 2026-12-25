import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { AuthService } from '../auth/auth.service';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { InviteService } from '../auth/invite.service';
import { hasPermission } from '../common/authorization/has-permission';
import {
  AUTH_USER_SELECT,
  buildAccess,
} from '../common/authorization/load-access';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import {
  BCRYPT_ROUNDS,
  PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_MINUTES,
  REPORTING_CHAIN_MAX_DEPTH,
} from '../common/constants';
import {
  describeError,
  describeMailError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { RetryAfterException } from '../common/errors/retry-after.exception';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  PermissionScope,
  Prisma,
  SystemRole,
} from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { passwordSetNoticeEmail } from '../mail/templates/password-set-notice.template';
import { PERSON_REF_SELECT } from '../common/person-ref';
import { PrismaService } from '../prisma/prisma.service';
import type { PermissionAction } from '../common/authorization/permission-action';
import { RolesService } from '../roles/roles.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { ListUsersDto, UserSort } from './dto/list-users.dto';
import type { SetUserPasswordDto } from './dto/set-user-password.dto';
import type { UpdateUserAssignmentDto } from './dto/update-user-assignment.dto';
import type { UpdateUserDto } from './dto/update-user.dto';
import type { AssigneeOptionsDto } from './dto/assignee-options.dto';
import type { OwnerOptionsDto } from './dto/owner-options.dto';
import type { UserOptionsDto } from './dto/user-options.dto';
import { UsersAccessService, type ManageAccess } from './users-access.service';
import { UserAvatarsService } from './user-avatars.service';
import type { UploadedAvatarFile } from './users-avatar.types';
import { hasCode, lockCompany, p2002Targets } from '../common/db-helpers';
import type {
  AssigneeOption,
  ImportAssignee,
  OwnerOption,
  Paginated,
  PasswordResetLinkResult,
  Recipient,
  RoleOption,
  UserDetail,
  UserOption,
  UserRef,
  UserStatus,
  UserSummary,
} from './users.types';

const MSG_USER_NOT_FOUND = 'User not found';
const MSG_ROLE_NOT_FOUND = 'Role not found';
const MSG_TEAM_NOT_FOUND = 'Team not found';
const MSG_MANAGER_NOT_FOUND = 'Reporting manager not found';
const MSG_MANAGER_INACTIVE = 'Reporting manager must be an active user';
const MSG_MANAGER_SELF_NON_SA =
  'You cannot set yourself as a reporting manager.';
const MSG_ROLE_ESCALATION =
  'You cannot assign a role with more access than your own.';
const MSG_OWN_ROLE = 'You cannot change your own role.';
const MSG_OWN_DEACTIVATE = 'You cannot deactivate yourself.';
const MSG_EMAIL_TAKEN = 'A user with this email already exists.';
const MSG_NOTHING = 'Nothing to update';
const MSG_LAST_SUPER_ADMIN =
  'The company must keep at least one active Super Admin.';
const MSG_NO_LIST_ACCESS = "You don't have access to this list";
const MSG_ASSIGNEE_INVALID = 'Choose an active person you can assign these to';
const MSG_WORK_ASSIGNEE_INVALID = 'Choose someone who can sign in';
const MSG_CANNOT_OPEN =
  "This person can't open this record. Choose someone else, or reassign the record first";
const MSG_OWN_PASSWORD = 'Change your own password on your profile page.';
const MSG_INACTIVE_PASSWORD = 'This user is inactive. Reactivate them first.';
const MSG_NO_PASSWORD_YET =
  "This person hasn't set a password yet. Use Resend invite instead.";
const MSG_MAIL_OFF =
  "Email isn't set up, so no link can be sent. Use Set password instead.";
const MSG_SAVE_FAILED = 'Failed to save user';
const MSG_LOAD_FAILED = 'Failed to load users';

const USER_INCLUDE = {
  companyRole: { select: { id: true, name: true, systemRole: true } },
  team: { select: { id: true, name: true } },
  avatar: { select: { id: true } },
  reportingManager: { select: PERSON_REF_SELECT },
  managedTeams: {
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  },
  _count: { select: { directReports: { where: { isActive: true } } } },
} satisfies Prisma.UserInclude;

type UserRecord = Prisma.UserGetPayload<{ include: typeof USER_INCLUDE }>;
type UserDb = Pick<Prisma.TransactionClient, 'user'>;

const SORT_MAP: Record<UserSort, Prisma.UserOrderByWithRelationInput> = {
  name: { name: 'asc' },
  '-name': { name: 'desc' },
  email: { email: 'asc' },
  '-email': { email: 'desc' },
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
};

function statusOf(record: {
  isActive: boolean;
  passwordSetAt: Date | null;
}): UserStatus {
  if (!record.isActive) return 'INACTIVE';
  return record.passwordSetAt === null ? 'INVITED' : 'ACTIVE';
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
    private readonly auth: AuthService,
    private readonly invites: InviteService,
    private readonly access: UsersAccessService,
    private readonly audit: AuditService,
    private readonly avatars: UserAvatarsService,
    private readonly mail: MailService,
  ) {}

  /**
   * One person as a reminder recipient (plan 17, 5.1): who they are and what
   * they may see, built with the same code as a signed-in person. Null when
   * the id is not a user of this company. No scope is applied: the caller
   * checks the recipient with `access`.
   */
  async recipientFor(
    companyId: string,
    userId: string,
    db: Pick<Prisma.TransactionClient, 'user'> = this.prisma,
  ): Promise<Recipient | null> {
    const row = await db.user.findFirst({
      where: { id: userId, companyId },
      select: { ...AUTH_USER_SELECT, emailSignature: true },
    });
    if (row === null || row.companyRole.companyId !== row.companyId) {
      return null;
    }
    const access = buildAccess(row);
    return {
      id: row.id,
      companyId: row.companyId,
      name: row.name,
      email: row.email,
      isActive: row.isActive,
      emailSignature: row.emailSignature,
      timeZone: row.company.timezone,
      access: {
        id: row.id,
        companyId: row.companyId,
        companyRole: access.companyRole,
        permissions: access.permissions,
        teamScopeUserIds: access.teamScopeUserIds,
      },
    };
  }

  /**
   * The person's email signature (plan 28d, 5.9), read at send time and never
   * cached. Null when none is set, the person is not in this company, or the
   * read fails: a signature never stops an email.
   */
  async signatureOf(companyId: string, userId: string): Promise<string | null> {
    try {
      const row = await this.prisma.user.findFirst({
        where: { id: userId, companyId },
        select: { emailSignature: true },
      });
      return row?.emailSignature ?? null;
    } catch (error) {
      this.logger.warn(`[users:signatureOf] ${describeError(error)}`);
      return null;
    }
  }

  /**
   * For the system (plan 23, 5.1; plan 25, 5.2): the active users whose role
   * sees all of one module in the company (that module's view with Company
   * scope, Super Admin included), at most `limit`, ordered by id. No scope:
   * the caller checks each person again at send time with `recipientFor`.
   */
  async moduleAdminIds(
    companyId: string,
    module: PermissionModule,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        companyId,
        isActive: true,
        companyRole: {
          companyId,
          OR: [
            { systemRole: SystemRole.SUPER_ADMIN },
            {
              permissions: {
                some: {
                  module,
                  canView: true,
                  scope: PermissionScope.COMPANY,
                },
              },
            },
          ],
        },
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /**
   * Plan 28, 5.12: the active users who may configure one module (Super Admin
   * included), at most `limit`, ordered by id. The caller checks each person
   * again with `recipientFor` before writing a notice.
   */
  async moduleConfigurerIds(
    companyId: string,
    module: PermissionModule,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        companyId,
        isActive: true,
        companyRole: {
          companyId,
          OR: [
            { systemRole: SystemRole.SUPER_ADMIN },
            { permissions: { some: { module, canConfigure: true } } },
          ],
        },
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /** Plan 28, 5.7: the oldest active Super Admin, the last stop for an automatic lead. */
  async oldestSuperAdminId(companyId: string): Promise<string | null> {
    const row = await this.prisma.user.findFirst({
      where: {
        companyId,
        isActive: true,
        companyRole: { companyId, systemRole: SystemRole.SUPER_ADMIN },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /** Payment reminders' admins: everyone who sees all billing (plan 23, 5.1). */
  billingAdminIds(companyId: string, limit: number): Promise<string[]> {
    return this.moduleAdminIds(companyId, PermissionModule.BILLING, limit);
  }

  // --- reads ---------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListUsersDto,
  ): Promise<Paginated<UserSummary>> {
    const and: Prisma.UserWhereInput[] = [];
    switch (query.status) {
      case 'ACTIVE':
        and.push({ isActive: true, passwordSetAt: { not: null } });
        break;
      case 'INVITED':
        and.push({ isActive: true, passwordSetAt: null });
        break;
      case 'INACTIVE':
        and.push({ isActive: false });
        break;
      case 'ALL':
        break;
      case undefined:
        and.push({ isActive: true });
        break;
      default: {
        const unreachable: never = query.status;
        throw new Error(String(unreachable));
      }
    }
    if (query.search) {
      and.push({
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { email: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.roleId) and.push({ companyRoleId: query.roleId });
    if (query.teamId) and.push({ teamId: query.teamId });
    else if (query.noTeam) and.push({ teamId: null });

    const where: Prisma.UserWhereInput = {
      companyId: user.companyId,
      ...ownerScope(user, PermissionModule.USERS, 'id'),
      AND: and,
    };

    try {
      const access = await this.access.getAccess(user);
      const [total, rows] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: USER_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toSummary(user, access, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<UserDetail> {
    try {
      const record = await this.prisma.user.findFirst({
        where: {
          id,
          companyId: user.companyId,
          ...ownerScope(user, PermissionModule.USERS, 'id'),
        },
        include: USER_INCLUDE,
      });
      if (!record) throw new NotFoundException(MSG_USER_NOT_FOUND);
      return this.toDetail(user, await this.access.getAccess(user), record);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async options(
    user: AuthUser,
    query: UserOptionsDto,
  ): Promise<Paginated<UserOption>> {
    const where: Prisma.UserWhereInput = {
      companyId: user.companyId,
      isActive: true,
      ...ownerScope(user, PermissionModule.USERS, 'id'),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: query.limit,
          select: {
            id: true,
            name: true,
            email: true,
            avatar: { select: { id: true } },
          },
        }),
      ]);
      return { items: rows, total, page: 1, limit: query.limit };
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Owner filter choices for a module: users inside the caller's scope for that
   * module, active first. Needs <module>.view, not USERS.view.
   */
  async ownerOptions(
    user: AuthUser,
    query: OwnerOptionsDto,
  ): Promise<Paginated<OwnerOption>> {
    if (!hasPermission(user, query.module, 'view')) {
      throw new ForbiddenException(MSG_NO_LIST_ACCESS);
    }
    const where: Prisma.UserWhereInput = {
      companyId: user.companyId,
      ...ownerScope(user, query.module, 'id'),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
          take: query.limit,
          select: PERSON_REF_SELECT,
        }),
      ]);
      return { items: rows, total, page: 1, limit: query.limit };
    } catch (error) {
      throw this.fail('ownerOptions', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * An import runs as the person who started it (plan 27, 5.10): the same
   * access as a sign-in, rebuilt from the database each time. Null when the
   * person is gone from this company or no longer active.
   */
  async actingUserFor(
    companyId: string,
    userId: string,
    db: Pick<Prisma.TransactionClient, 'user'> = this.prisma,
  ): Promise<AuthUser | null> {
    const row = await db.user.findFirst({
      where: { id: userId, companyId },
      select: AUTH_USER_SELECT,
    });
    if (
      row === null ||
      !row.isActive ||
      row.companyRole.companyId !== row.companyId
    ) {
      return null;
    }
    return {
      id: row.id,
      companyId: row.companyId,
      email: row.email,
      name: row.name,
      teamId: row.teamId,
      reportingManagerId: row.reportingManagerId,
      sessionId: 'import',
      company: row.company,
      ...buildAccess(row),
    };
  }

  /**
   * An import's "Assigned to" column (plan 27, 5.7): active people matched by
   * email, or by exact name when that is unique, each with whether the caller
   * could give them records of `module` (the checks `lockAssignee` makes).
   * Keys are the lower-cased text as typed. Nothing is locked here.
   */
  async importAssignees(
    user: AuthUser,
    module: PermissionModule,
    values: readonly string[],
  ): Promise<Map<string, ImportAssignee>> {
    const wanted = [...new Set(values.map((v) => v.trim().toLowerCase()))];
    const found = new Map<string, ImportAssignee>();
    if (wanted.length === 0) return found;
    const byId = new Map<
      string,
      { id: string; email: string; name: string; companyRoleId: string }
    >();
    // Names are matched in chunks, like the emails, so no value is left out.
    for (let i = 0; i < wanted.length; i += 200) {
      const chunk = wanted.slice(i, i + 200);
      const rows = await this.prisma.user.findMany({
        where: {
          companyId: user.companyId,
          isActive: true,
          OR: [
            { email: { in: chunk } },
            ...chunk.map((name): Prisma.UserWhereInput => ({
              name: { equals: name, mode: 'insensitive' },
            })),
          ],
        },
        select: { id: true, email: true, name: true, companyRoleId: true },
      });
      for (const row of rows) byId.set(row.id, row);
    }
    const people = [...byId.values()];
    const roleIds = new Set(
      await this.roles.roleIdsAllowing(
        user.companyId,
        [module],
        ['view', 'edit'],
      ),
    );
    const scoped = new Set(
      (
        await this.prisma.user.findMany({
          where: {
            companyId: user.companyId,
            id: { in: people.map((person) => person.id) },
            ...ownerScope(user, module, 'id'),
          },
          select: { id: true },
        })
      ).map((row) => row.id),
    );
    const byName = new Map<string, string[]>();
    for (const person of people) {
      const key = person.name.trim().toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), person.id]);
    }
    for (const value of wanted) {
      const byEmail = people.find((person) => person.email === value);
      const names = byName.get(value) ?? [];
      const id = byEmail?.id ?? (names.length === 1 ? names[0] : undefined);
      if (id === undefined) {
        if (names.length > 1) found.set(value, 'AMBIGUOUS');
        continue;
      }
      const person = byId.get(id);
      found.set(value, {
        id,
        assignable:
          person !== undefined &&
          roleIds.has(person.companyRoleId) &&
          scoped.has(id),
      });
    }
    return found;
  }

  /**
   * Names of people for an export's About sheet: only users inside the
   * caller's scope for `module` (the same set as its owner filter), so an id
   * outside it reads as unknown (plan 27, B2.5).
   */
  async namesByIds(
    user: AuthUser,
    module: PermissionModule,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: {
        companyId: user.companyId,
        id: { in: [...ids] },
        ...ownerScope(user, module, 'id'),
      },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  /**
   * Staff names for the audit log viewer: any user of the company, whatever
   * the reader's scope (staff names only, no customer data; plan 27, 5.15).
   * Callers must already hold the audit log right.
   */
  async staffRefs(
    companyId: string,
    ids?: readonly string[],
  ): Promise<UserRef[]> {
    if (ids !== undefined && ids.length === 0) return [];
    return this.prisma.user.findMany({
      where: {
        companyId,
        ...(ids === undefined ? {} : { id: { in: [...ids] } }),
      },
      select: { id: true, name: true, isActive: true },
    });
  }

  async roleOptions(user: AuthUser): Promise<Paginated<RoleOption>> {
    try {
      const assignable = await this.roles.listAssignableRoles(user);
      return {
        items: assignable.map((role) => ({ ...role })),
        total: assignable.length,
        page: 1,
        limit: 100,
      };
    } catch (error) {
      throw this.fail('roleOptions', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * People the caller may give records of the listed modules to: active, in
   * the caller's scope for every module, and in a role that can view and edit
   * them. Same conditions as `lockAssignee`, so nobody is offered who would
   * be refused. Needs <module>.assign for every module asked.
   */
  async assigneeOptions(
    user: AuthUser,
    query: AssigneeOptionsDto,
    /** Extra filter ANDed in, such as `canOpenWhere` for a follow-up picker. */
    extra?: Prisma.UserWhereInput,
  ): Promise<Paginated<AssigneeOption>> {
    const modules: PermissionModule[] = query.modules;
    if (
      !modules.every(
        (module) =>
          hasPermission(user, module, 'assign') &&
          hasPermission(user, module, 'view'),
      )
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const roleIds = await this.roles.roleIdsAllowing(
        user.companyId,
        modules,
        ['view', 'edit'],
      );
      const where: Prisma.UserWhereInput = {
        companyId: user.companyId,
        isActive: true,
        companyRoleId: { in: roleIds },
        AND: [
          ...modules.map((module): Prisma.UserWhereInput =>
            ownerScope(user, module, 'id'),
          ),
          ...(query.excludeId ? [{ id: { not: query.excludeId } }] : []),
          ...(extra ? [extra] : []),
          ...(query.search
            ? [
                {
                  name: {
                    contains: query.search,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
        ],
      };
      const [total, rows] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: query.limit,
          select: {
            id: true,
            name: true,
            passwordSetAt: true,
            companyRole: { select: { name: true } },
            avatar: { select: { id: true } },
          },
        }),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          roleName: row.companyRole.name,
          invited: row.passwordSetAt === null,
          avatar: row.avatar,
        })),
        total,
        page: 1,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('assigneeOptions', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Checks and share-locks a new owner inside the caller's transaction:
   * in the caller's scope for every module, active, in a role with view and
   * edit on each. The lock conflicts with the update in `deactivate`, so
   * nobody receives records at the moment they are deactivated. One 400
   * message for every failure, so nothing leaks. `field` names the input the
   * error lands on.
   */
  async lockAssignee(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    newOwnerId: string,
    modules: readonly PermissionModule[],
    field = 'newOwnerId',
    message = MSG_ASSIGNEE_INVALID,
  ): Promise<void> {
    if (!modules.every((module) => isInScope(user, module, newOwnerId))) {
      throw fieldError(field, message);
    }
    const [assignee] = await tx.$queryRaw<{ companyRoleId: string }[]>`
      SELECT "companyRoleId" FROM "User"
      WHERE "id" = ${newOwnerId}::uuid AND "companyId" = ${user.companyId}::uuid
        AND "isActive"
      FOR SHARE`;
    if (
      !assignee ||
      !(await this.roles.lockRoleAllowing(
        tx,
        user.companyId,
        assignee.companyRoleId,
        modules,
        ['view', 'edit'],
      ))
    ) {
      throw fieldError(field, message);
    }
  }

  /** Plan 28: people by id inside one company, as references for the Meta pages. */
  async refsByIds(
    companyId: string,
    ids: readonly string[],
  ): Promise<Map<string, UserRef>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.user.findMany({
      where: { companyId, id: { in: unique } },
      select: { id: true, name: true, isActive: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  /**
   * Plan 28, 5.7: which of these people could hold an automatic lead right
   * now (active, role with the module's view and edit). A read for the form
   * list; `lockIntakeOwner` is the check that counts.
   */
  async eligibleIntakeOwners(
    companyId: string,
    ids: readonly string[],
    modules: readonly PermissionModule[],
  ): Promise<Set<string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Set();
    const people = await this.prisma.user.findMany({
      where: { companyId, isActive: true, id: { in: unique } },
      select: { id: true, companyRoleId: true },
    });
    const roles = new Set(
      await this.roles.roleIdsAllowing(companyId, modules, ['view', 'edit']),
    );
    return new Set(
      people.filter((p) => roles.has(p.companyRoleId)).map((p) => p.id),
    );
  }

  /**
   * Plan 28, 5.7: for an automatic lead there is no caller. Share-locks the
   * user (conflicts with `deactivate`) and checks they are active in this
   * company and in a role with LEADS view and edit. False instead of a throw.
   */
  async lockIntakeOwner(
    tx: Prisma.TransactionClient,
    companyId: string,
    userId: string,
    modules: readonly PermissionModule[],
  ): Promise<boolean> {
    const [owner] = await tx.$queryRaw<{ companyRoleId: string }[]>`
      SELECT "companyRoleId" FROM "User"
      WHERE "id" = ${userId}::uuid AND "companyId" = ${companyId}::uuid
        AND "isActive"
      FOR SHARE`;
    if (!owner) return false;
    return this.roles.lockRoleAllowing(
      tx,
      companyId,
      owner.companyRoleId,
      modules,
      ['view', 'edit'],
    );
  }

  /**
   * Onboarding (plan 21, 5.6): share-locks the people named as who does a
   * client's service and checks they are active in this company, so nobody is
   * given work at the moment they are deactivated. 400 on `field` otherwise,
   * with one message, so nothing leaks.
   */
  async lockActiveForWork(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    ids: readonly string[],
    field = 'services',
  ): Promise<void> {
    if (ids.length === 0) return;
    const sorted = [...new Set(ids)].sort();
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "User"
      WHERE "companyId" = ${companyId}::uuid AND "isActive"
        AND "id" IN (${Prisma.join(sorted.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY "id" FOR SHARE`;
    if (rows.length !== sorted.length) {
      throw fieldError(field, MSG_WORK_ASSIGNEE_INVALID);
    }
  }

  /**
   * Who can open a record of `module` owned by `ownerId`, by their own role
   * (plan 15, 5.3): a Super Admin; or a role with view on the module and either
   * Company scope, or being the owner, or Team scope and being the owner's
   * reporting manager or the manager of the owner's team. Picker and save use
   * this same filter.
   */
  canOpenWhere(
    module: PermissionModule,
    ownerId: string,
  ): Prisma.UserWhereInput {
    const viewing = (scope?: 'COMPANY' | 'TEAM'): Prisma.UserWhereInput => ({
      companyRole: {
        permissions: {
          some: {
            module,
            canView: true,
            ...(scope === undefined ? {} : { scope }),
          },
        },
      },
    });
    return {
      OR: [
        { companyRole: { systemRole: SystemRole.SUPER_ADMIN } },
        { AND: [viewing('COMPANY')] },
        { id: ownerId, AND: [viewing()] },
        {
          AND: [
            viewing('TEAM'),
            {
              OR: [
                { directReports: { some: { id: ownerId } } },
                {
                  managedTeams: {
                    some: { members: { some: { id: ownerId } } },
                  },
                },
              ],
            },
          ],
        },
      ],
    };
  }

  /**
   * 400 on `field` unless the person can open the record (see
   * `canOpenWhere`). Run after `lockAssignee` in the same transaction.
   */
  async assertCanOpen(
    tx: Pick<Prisma.TransactionClient, 'user'>,
    companyId: string,
    personId: string,
    module: PermissionModule,
    ownerId: string,
    field: string,
  ): Promise<void> {
    const found = await tx.user.count({
      where: {
        id: personId,
        companyId,
        AND: [this.canOpenWhere(module, ownerId)],
      },
    });
    if (found === 0) throw fieldError(field, MSG_CANNOT_OPEN);
  }

  /** Whether the person's role has every action on every module; share-locks the role. */
  async roleAllows(
    tx: Prisma.TransactionClient,
    companyId: string,
    personId: string,
    modules: readonly PermissionModule[],
    actions: readonly PermissionAction[],
  ): Promise<boolean> {
    const [person] = await tx.$queryRaw<{ companyRoleId: string }[]>`
      SELECT "companyRoleId" FROM "User"
      WHERE "id" = ${personId}::uuid AND "companyId" = ${companyId}::uuid
      FOR SHARE`;
    if (!person) return false;
    return this.roles.lockRoleAllowing(
      tx,
      companyId,
      person.companyRoleId,
      modules,
      actions,
    );
  }

  async assertOwnershipSource(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<void> {
    const exists = await tx.user.findFirst({
      where: { companyId, id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('User not found');
  }

  // --- writes --------------------------------------------------------------

  async create(
    user: AuthUser,
    dto: CreateUserDto,
  ): Promise<{ user: UserDetail; inviteEmailSent: boolean }> {
    try {
      const access = await this.access.getAccess(user);
      // Never revealed: login is impossible until the invite link is used.
      const passwordHash = await bcrypt.hash(
        randomBytes(32).toString('hex'),
        BCRYPT_ROUNDS,
      );

      const created = await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        await this.assertEmailFree(tx, dto.email);
        await this.resolveRole(user, access, dto.companyRoleId);
        if (dto.teamId) await this.resolveTeam(tx, user, dto.teamId);
        if (dto.reportingManagerId) {
          await this.resolveManager(tx, user, dto.reportingManagerId);
        }
        const row = await tx.user.create({
          data: {
            companyId: user.companyId,
            companyRoleId: dto.companyRoleId,
            teamId: dto.teamId ?? null,
            reportingManagerId: dto.reportingManagerId ?? null,
            email: dto.email,
            name: dto.name,
            passwordHash,
            isActive: true,
            passwordSetAt: null,
          },
          include: USER_INCLUDE,
        });
        await this.audit.record(tx, this.actor(user), [
          {
            action: 'user.created',
            entityId: row.id,
            after: {
              companyRoleId: row.companyRoleId,
              teamId: row.teamId,
              reportingManagerId: row.reportingManagerId,
            },
          },
        ]);
        return row;
      });
      this.logger.log(
        `[users:create] actor=${user.id} user=${created.id} changes=create`,
      );

      let inviteEmailSent = false;
      try {
        const result = await this.invites.sendInvite({
          id: created.id,
          companyId: created.companyId,
          name: created.name,
          email: created.email,
        });
        inviteEmailSent = result.emailSent;
      } catch (error) {
        this.logger.error(
          `[users:create] invite failed: ${describeError(error)}`,
        );
      }
      return {
        user: this.toDetail(user, access, created),
        inviteEmailSent,
      };
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserDetail> {
    if (
      dto.name === undefined &&
      dto.email === undefined &&
      dto.emailSignature === undefined
    ) {
      throw new BadRequestException(MSG_NOTHING);
    }
    try {
      const access = await this.access.getAccess(user);
      const detail = await this.prisma.$transaction(async (tx) => {
        // Row lock first, so the old name and email are the ones replaced.
        await this.lockUser(tx, user, id);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);

        const data: Prisma.UserUpdateInput = {};
        const changes: string[] = [];
        if (dto.name !== undefined && dto.name !== target.name) {
          data.name = dto.name;
          changes.push('name');
        }
        const emailChanged =
          dto.email !== undefined && dto.email !== target.email;
        if (emailChanged && dto.email !== undefined) {
          await this.assertEmailFree(tx, dto.email, target.id);
          data.email = dto.email;
          changes.push('email');
        }
        if (
          dto.emailSignature !== undefined &&
          dto.emailSignature !== target.emailSignature
        ) {
          data.emailSignature = dto.emailSignature;
          changes.push('emailSignature');
        }
        if (changes.length === 0) return this.toDetail(user, access, target);

        const updated = await tx.user.update({
          where: { id: target.id },
          data,
          include: USER_INCLUDE,
        });
        if (emailChanged) {
          await this.auth.revokeUserCredentials(tx, target.id, new Date(), {
            sessions: false,
          });
        }
        const diff = diffFields(['name', 'email', 'emailSignature'], target, {
          name: data.name,
          email: data.email,
          emailSignature: data.emailSignature,
        });
        if (diff) {
          await this.audit.record(tx, this.actor(user), [
            { action: 'user.updated', entityId: target.id, ...diff },
          ]);
        }
        this.logger.log(
          `[users:update] actor=${user.id} user=${target.id} changes=${changes.join(',')}`,
        );
        return this.toDetail(user, access, updated);
      });
      return detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Another person's picture (plan 28d, 4.3): the same scope and
   * "could manage this role" rules as editing their details. The target is
   * checked before anything is stored and again under the row lock.
   */
  async uploadAvatar(
    user: AuthUser,
    id: string,
    file: UploadedAvatarFile | undefined,
  ): Promise<UserDetail> {
    let access: ManageAccess;
    try {
      access = await this.access.getAccess(user);
      this.assertManageable(
        access,
        await this.loadTarget(this.prisma, user, id),
      );
    } catch (error) {
      throw this.fail('uploadAvatar', error, MSG_SAVE_FAILED);
    }
    const prepared = await this.avatars.prepare(user.companyId, id, file);
    try {
      const oldKey = await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, user, id);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);
        return this.avatars.replaceWithin(tx, this.actor(user), prepared);
      });
      await this.avatars.removeContent(oldKey);
      this.logger.log(
        `[users:uploadAvatar] actor=${user.id} user=${id} changed`,
      );
      return await this.get(user, id);
    } catch (error) {
      const survivor = await this.avatars.abandon(user.companyId, prepared);
      if (survivor !== null) return await this.get(user, id);
      throw this.fail('uploadAvatar', error, MSG_SAVE_FAILED);
    }
  }

  async removeAvatar(user: AuthUser, id: string): Promise<UserDetail> {
    try {
      const access = await this.access.getAccess(user);
      const oldKey = await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, user, id);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);
        return this.avatars.removeWithin(tx, this.actor(user), target.id);
      });
      await this.avatars.removeContent(oldKey);
      if (oldKey !== null) {
        this.logger.log(
          `[users:removeAvatar] actor=${user.id} user=${id} removed`,
        );
      }
      return await this.get(user, id);
    } catch (error) {
      throw this.fail('removeAvatar', error, MSG_SAVE_FAILED);
    }
  }

  async updateAssignment(
    user: AuthUser,
    id: string,
    dto: UpdateUserAssignmentDto,
  ): Promise<UserDetail> {
    if (
      dto.companyRoleId === undefined &&
      dto.teamId === undefined &&
      dto.reportingManagerId === undefined
    ) {
      throw new BadRequestException(MSG_NOTHING);
    }
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);

        const data: Prisma.UserUncheckedUpdateInput = {};
        const changes: string[] = [];

        if (
          dto.companyRoleId !== undefined &&
          dto.companyRoleId !== target.companyRole.id
        ) {
          if (target.id === user.id) throw new ForbiddenException(MSG_OWN_ROLE);
          await this.resolveRole(user, access, dto.companyRoleId);
          if (
            target.isActive &&
            target.companyRole.systemRole === SystemRole.SUPER_ADMIN
          ) {
            await this.assertAnotherSuperAdmin(tx, user, target.id);
          }
          data.companyRoleId = dto.companyRoleId;
          changes.push('role');
        }

        if (dto.teamId !== undefined && dto.teamId !== target.team?.id) {
          if (dto.teamId !== null) await this.resolveTeam(tx, user, dto.teamId);
          data.teamId = dto.teamId;
          changes.push('team');
        }

        if (
          dto.reportingManagerId !== undefined &&
          dto.reportingManagerId !== target.reportingManager?.id
        ) {
          if (dto.reportingManagerId !== null) {
            if (dto.reportingManagerId === target.id) {
              throw new BadRequestException(
                'A user cannot report to themselves',
              );
            }
            const manager = await this.resolveManager(
              tx,
              user,
              dto.reportingManagerId,
            );
            await this.assertNoLoop(tx, user, target, manager);
          }
          data.reportingManagerId = dto.reportingManagerId;
          changes.push('reportingManager');
        }

        if (changes.length === 0) return this.toDetail(user, access, target);

        const updated = await tx.user.update({
          where: { id: target.id },
          data,
          include: USER_INCLUDE,
        });
        // The company lock serialises every writer of these three columns.
        const diff = diffFields(
          ['companyRoleId', 'teamId', 'reportingManagerId'],
          {
            companyRoleId: target.companyRole.id,
            teamId: target.team?.id ?? null,
            reportingManagerId: target.reportingManager?.id ?? null,
          },
          data,
        );
        if (diff) {
          await this.audit.record(tx, this.actor(user), [
            {
              action: 'user.assignment_changed',
              entityId: target.id,
              ...diff,
            },
          ]);
        }
        this.logger.log(
          `[users:updateAssignment] actor=${user.id} user=${target.id} changes=${changes.join(',')}`,
        );
        return this.toDetail(user, access, updated);
      });
    } catch (error) {
      throw this.fail('updateAssignment', error, MSG_SAVE_FAILED);
    }
  }

  async deactivate(user: AuthUser, id: string): Promise<UserDetail> {
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);
        if (target.id === user.id) {
          throw new ForbiddenException(MSG_OWN_DEACTIVATE);
        }
        if (!target.isActive) {
          throw new ConflictException('This user is already inactive.');
        }
        if (target.companyRole.systemRole === SystemRole.SUPER_ADMIN) {
          await this.assertAnotherSuperAdmin(tx, user, target.id);
        }
        if (target.managedTeams.length > 0) {
          const names = target.managedTeams.map((team) => team.name).join(', ');
          throw new ConflictException(
            `${target.name} manages ${names}. Choose a new manager first.`,
          );
        }
        const reports = target._count.directReports;
        if (reports > 0) {
          throw new ConflictException(
            `${target.name} has ${reports} active direct ${reports === 1 ? 'report' : 'reports'}. Assign them a new reporting manager first.`,
          );
        }

        const now = new Date();
        const updated = await tx.user.update({
          where: { id: target.id },
          data: { isActive: false },
          include: USER_INCLUDE,
        });
        await this.auth.revokeUserCredentials(tx, target.id, now, {
          sessions: true,
        });
        await this.audit.record(tx, this.actor(user), [
          { action: 'user.deactivated', entityId: target.id },
        ]);
        this.logger.log(
          `[users:deactivate] actor=${user.id} user=${target.id} changes=isActive`,
        );
        return this.toDetail(user, access, updated);
      });
    } catch (error) {
      throw this.fail('deactivate', error, MSG_SAVE_FAILED);
    }
  }

  async reactivate(user: AuthUser, id: string): Promise<UserDetail> {
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const target = await this.loadTarget(tx, user, id);
        this.assertManageable(access, target);
        if (target.isActive) {
          throw new ConflictException('This user is already active.');
        }
        const updated = await tx.user.update({
          where: { id: target.id },
          data: { isActive: true },
          include: USER_INCLUDE,
        });
        await this.audit.record(tx, this.actor(user), [
          { action: 'user.reactivated', entityId: target.id },
        ]);
        this.logger.log(
          `[users:reactivate] actor=${user.id} user=${target.id} changes=isActive`,
        );
        return this.toDetail(user, access, updated);
      });
    } catch (error) {
      throw this.fail('reactivate', error, MSG_SAVE_FAILED);
    }
  }

  async resendInvite(
    user: AuthUser,
    id: string,
  ): Promise<{ inviteEmailSent: boolean }> {
    try {
      const access = await this.access.getAccess(user);
      const target = await this.loadTarget(this.prisma, user, id);
      this.assertManageable(access, target);
      if (target.passwordSetAt !== null) {
        throw new ConflictException('This user has already set a password.');
      }
      if (!target.isActive) {
        throw new ConflictException('This user is inactive.');
      }
      const result = await this.invites.sendInvite({
        id: target.id,
        companyId: target.companyId,
        name: target.name,
        email: target.email,
      });
      if (result.retryAfterSeconds !== undefined) {
        throw new RetryAfterException(
          'An invite was sent less than a minute ago.',
          result.retryAfterSeconds || PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
        );
      }
      this.logger.log(
        `[users:resendInvite] actor=${user.id} user=${target.id} changes=invite`,
      );
      return { inviteEmailSent: result.emailSent };
    } catch (error) {
      throw this.fail('resendInvite', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Plan 28e, 5.2: emails the person the standard reset link. Scope,
   * manageability, self, inactive, no-password and mail checks run before
   * anything is written. The link and token are never logged or returned.
   */
  async sendPasswordResetLink(
    user: AuthUser,
    id: string,
  ): Promise<PasswordResetLinkResult> {
    try {
      const access = await this.access.getAccess(user);
      const target = await this.loadTarget(this.prisma, user, id);
      this.assertResettable(access, user, target);
      if (target.passwordSetAt === null) {
        throw new ConflictException(MSG_NO_PASSWORD_YET);
      }
      if (!this.mail.isConfigured()) {
        throw new ConflictException(MSG_MAIL_OFF);
      }
      const result = await this.invites.sendResetLink(
        {
          id: target.id,
          companyId: target.companyId,
          name: target.name,
          email: target.email,
        },
        { companyId: user.companyId, id: user.id, name: user.name },
      );
      if (result.unavailable) {
        throw new ConflictException(MSG_INACTIVE_PASSWORD);
      }
      if (result.retryAfterSeconds !== undefined) {
        throw new RetryAfterException(
          'A reset link was sent less than a minute ago.',
          result.retryAfterSeconds || PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS,
        );
      }
      this.logger.log(
        `[users:sendPasswordResetLink] actor=${user.id} user=${target.id} emailSent=${String(result.emailSent)}`,
      );
      return {
        emailSent: result.emailSent,
        expiresInMinutes: PASSWORD_RESET_TOKEN_TTL_MINUTES,
      };
    } catch (error) {
      throw this.fail('sendPasswordResetLink', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Plan 28e, 5.3: an admin sets the person's password. Checked on a plain
   * read first (no bcrypt work for a refused request), hashed outside the
   * transaction, then checked again under the user row lock. Ends every
   * session and voids every reset and invite link. The password is never
   * logged, audited or returned.
   */
  async setPassword(
    user: AuthUser,
    id: string,
    dto: SetUserPasswordDto,
  ): Promise<UserDetail> {
    try {
      const access = await this.access.getAccess(user);
      this.assertResettable(
        access,
        user,
        await this.loadTarget(this.prisma, user, id),
      );
      const passwordHash = await this.auth.hashPassword(dto.newPassword);
      const now = new Date();
      const changed = await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, user, id);
        const target = await this.loadTarget(tx, user, id);
        this.assertResettable(access, user, target);
        await this.auth.replacePassword(tx, {
          userId: target.id,
          passwordHash,
          now,
          markSet: target.passwordSetAt === null,
        });
        await this.audit.record(tx, this.actor(user), [
          { action: 'user.password_set', entityId: target.id },
        ]);
        const updated = await tx.user.findFirst({
          where: { id: target.id, companyId: user.companyId },
          include: USER_INCLUDE,
        });
        if (!updated) throw new NotFoundException(MSG_USER_NOT_FOUND);
        return updated;
      });
      this.logger.log(
        `[users:setPassword] actor=${user.id} user=${changed.id} changes=password`,
      );
      await this.sendPasswordSetNotice(user, changed, now);
      return this.toDetail(user, access, changed);
    } catch (error) {
      throw this.fail('setPassword', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -------------------------------------------------------------

  private actor(user: AuthUser): { companyId: string; id: string } {
    return { companyId: user.companyId, id: user.id };
  }

  private async lockUser(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid FOR NO KEY UPDATE`;
  }

  private async loadTarget(
    db: UserDb,
    user: AuthUser,
    id: string,
  ): Promise<UserRecord> {
    const target = await db.user.findFirst({
      where: { id, companyId: user.companyId },
      include: USER_INCLUDE,
    });
    if (!target || !isInScope(user, PermissionModule.USERS, target.id)) {
      throw new NotFoundException(MSG_USER_NOT_FOUND);
    }
    return target;
  }

  private assertManageable(access: ManageAccess, target: UserRecord): void {
    const reason = this.access.lockReason(access, {
      roleId: target.companyRole.id,
      systemRole: target.companyRole.systemRole,
    });
    if (reason) throw new ForbiddenException(reason);
  }

  /** Plan 28e, 5.1: manageable, not yourself, active. Used before and under the row lock. */
  private assertResettable(
    access: ManageAccess,
    user: AuthUser,
    target: UserRecord,
  ): void {
    this.assertManageable(access, target);
    if (target.id === user.id) throw new ForbiddenException(MSG_OWN_PASSWORD);
    if (!target.isActive) {
      throw new ConflictException(MSG_INACTIVE_PASSWORD);
    }
  }

  /** Plan 28e, Q6: best effort, no password and no link; never fails the request. */
  private async sendPasswordSetNotice(
    user: AuthUser,
    target: UserRecord,
    changedAt: Date,
  ): Promise<void> {
    if (!this.mail.isConfigured()) return;
    try {
      const content = passwordSetNoticeEmail({
        name: target.name,
        changedByName: user.name,
        changedAt,
        timeZone: user.company.timezone,
      });
      await this.mail.send({ to: target.email, ...content });
    } catch (error) {
      this.logger.error(
        `[users:setPassword] notice failed: ${describeMailError(error)}`,
      );
    }
  }

  private async assertEmailFree(
    db: UserDb,
    email: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await db.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (clash && clash.id !== excludeId) {
      throw new ConflictException(MSG_EMAIL_TAKEN);
    }
  }

  /** 404 for unknown / other company / hidden Super Admin role, 403 for a wider role. */
  private async resolveRole(
    user: AuthUser,
    access: ManageAccess,
    roleId: string,
  ): Promise<void> {
    const ref = await this.roles.findRoleRef(user, roleId);
    if (
      !ref ||
      (ref.systemRole === SystemRole.SUPER_ADMIN && !user.isSuperAdmin)
    ) {
      throw new NotFoundException(MSG_ROLE_NOT_FOUND);
    }
    if (!access.isSuperAdmin && !access.roleIds.has(ref.id)) {
      throw new ForbiddenException(MSG_ROLE_ESCALATION);
    }
  }

  private async resolveTeam(
    db: Pick<Prisma.TransactionClient, 'team'>,
    user: AuthUser,
    teamId: string,
  ): Promise<void> {
    const team = await db.team.findFirst({
      where: {
        id: teamId,
        companyId: user.companyId,
        ...this.access.teamScopeWhere(user),
      },
      select: { id: true },
    });
    if (!team) throw new NotFoundException(MSG_TEAM_NOT_FOUND);
  }

  private async resolveManager(
    db: UserDb,
    user: AuthUser,
    managerId: string,
  ): Promise<{ id: string; name: string }> {
    const manager = await db.user.findFirst({
      where: { id: managerId, companyId: user.companyId },
      select: { id: true, name: true, isActive: true },
    });
    if (!manager || !isInScope(user, PermissionModule.USERS, manager.id)) {
      throw new NotFoundException(MSG_MANAGER_NOT_FOUND);
    }
    if (!user.isSuperAdmin && manager.id === user.id) {
      throw new ForbiddenException(MSG_MANAGER_SELF_NON_SA);
    }
    if (!manager.isActive) throw new BadRequestException(MSG_MANAGER_INACTIVE);
    return { id: manager.id, name: manager.name };
  }

  /** Walks up from the proposed manager; reaching the target means a loop. */
  private async assertNoLoop(
    db: UserDb,
    user: AuthUser,
    target: { id: string; name: string },
    manager: { id: string; name: string },
  ): Promise<void> {
    const names: string[] = [target.name];
    let currentId: string | null = manager.id;
    for (let depth = 0; depth <= REPORTING_CHAIN_MAX_DEPTH; depth += 1) {
      if (currentId === null) return;
      if (currentId === target.id) {
        names.push(target.name);
        throw new BadRequestException(
          `This would create a reporting loop: ${names.join(' → ')}`,
        );
      }
      const row: { name: string; reportingManagerId: string | null } | null =
        await db.user.findFirst({
          where: { id: currentId, companyId: user.companyId },
          select: { name: true, reportingManagerId: true },
        });
      if (!row) return;
      names.push(row.name);
      currentId = row.reportingManagerId;
    }
    throw new BadRequestException('The reporting chain is too deep.');
  }

  private async assertAnotherSuperAdmin(
    db: UserDb,
    user: AuthUser,
    excludeId: string,
  ): Promise<void> {
    const others = await db.user.count({
      where: {
        companyId: user.companyId,
        isActive: true,
        passwordSetAt: { not: null },
        id: { not: excludeId },
        companyRole: { systemRole: SystemRole.SUPER_ADMIN },
      },
    });
    if (others === 0) throw new ConflictException(MSG_LAST_SUPER_ADMIN);
  }

  private toSummary(
    user: AuthUser,
    access: ManageAccess,
    record: UserRecord,
  ): UserSummary {
    const manageReason = this.access.lockReason(access, {
      roleId: record.companyRole.id,
      systemRole: record.companyRole.systemRole,
    });
    const canEdit =
      hasPermission(user, PermissionModule.USERS, 'edit') &&
      manageReason === null;
    const isSelf = record.id === user.id;
    const canReset =
      hasPermission(user, PermissionModule.USERS, 'configure') &&
      manageReason === null &&
      !isSelf &&
      record.isActive;
    return {
      id: record.id,
      name: record.name,
      email: record.email,
      avatar: record.avatar,
      status: statusOf(record),
      role: {
        id: record.companyRole.id,
        name: record.companyRole.name,
        systemRole: record.companyRole.systemRole,
      },
      team: record.team ? { id: record.team.id, name: record.team.name } : null,
      reportingManager: record.reportingManager
        ? {
            id: record.reportingManager.id,
            name: record.reportingManager.name,
            isActive: record.reportingManager.isActive,
            avatar: record.reportingManager.avatar,
          }
        : null,
      createdAt: record.createdAt.toISOString(),
      actions: {
        editDetails: canEdit,
        editAssignment: canEdit,
        changeStatus: canEdit && !isSelf,
        resendInvite:
          canEdit && record.isActive && record.passwordSetAt === null,
        sendResetLink: canReset && record.passwordSetAt !== null,
        setPassword: canReset,
      },
      lockReason: manageReason,
    };
  }

  private toDetail(
    user: AuthUser,
    access: ManageAccess,
    record: UserRecord,
  ): UserDetail {
    return {
      ...this.toSummary(user, access, record),
      emailSignature: record.emailSignature,
      managedTeams: record.managedTeams.map((team) => ({
        id: team.id,
        name: team.name,
      })),
      directReportCount: record._count.directReports,
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error);
      if (targets.some((t) => t.includes('email'))) {
        return new ConflictException(MSG_EMAIL_TAKEN);
      }
      this.logger.warn(
        `[users:${method}] unique conflict on ${targets.join(',') || 'unknown'}`,
      );
      return new ConflictException(fallbackMessage);
    }
    this.logger.error(`[users:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
