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
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
} from '../common/authorization/permission-action';
import { roleExceedsUser } from '../common/authorization/role-escalation';
import { describeError } from '../common/errors/describe-error';
import { hasCode, lockCompany, p2002Targets } from '../common/db-helpers';
import { diffRole, snapshotPermission } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import type { PermissionAction } from '../common/authorization/permission-action';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  PermissionScope,
  SystemRole,
  type Prisma,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRoleDto } from './dto/create-role.dto';
import type { ListRolesDto } from './dto/list-roles.dto';
import type { RoleState } from '../audit/audit-diff';
import type { RolePermissionDto } from './dto/role-permission.dto';
import type { UpdateRoleDto } from './dto/update-role.dto';
import type {
  AssignableRole,
  Paginated,
  RoleDetail,
  RolePermissionEntry,
  RoleSummary,
} from './roles.types';

const MSG_SUPER_ADMIN_CHANGE = 'The Super Admin role cannot be changed.';
const MSG_SUPER_ADMIN_DELETE = 'The Super Admin role cannot be deleted.';
const MSG_ROLES_LOCKED =
  'Roles & permissions are managed by the Super Admin only.';
const MSG_BUILT_IN = 'Built-in roles cannot be deleted.';
const MSG_DEFAULT = 'The default role cannot be deleted.';
const MSG_NOT_FOUND = 'Role not found';
const MSG_DUPLICATE = 'A role with this name already exists';
const MSG_SAVE_FAILED = 'Failed to save role';
const MSG_AUDIT_VIEW_ONLY =
  'The audit log can only be viewed, by the whole company';
const MSG_INTEGRATIONS_ONLY =
  'Integrations can only be viewed or configured, by the whole company';
const CODE_MAX_LENGTH = 60;

const ROLE_INCLUDE = {
  permissions: true,
  _count: { select: { users: true } },
} satisfies Prisma.CompanyRoleInclude;

const LIST_INCLUDE = {
  _count: { select: { users: true } },
} satisfies Prisma.CompanyRoleInclude;

type RoleRecord = Prisma.CompanyRoleGetPayload<{
  include: typeof ROLE_INCLUDE;
}>;

type RoleListRecord = Prisma.CompanyRoleGetPayload<{
  include: typeof LIST_INCLUDE;
}>;

const NOT_SUPER_ADMIN: Prisma.CompanyRoleWhereInput = {
  OR: [{ systemRole: null }, { systemRole: { not: SystemRole.SUPER_ADMIN } }],
};

type FlagRow = {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canImport: boolean;
  canExport: boolean;
  canAssign: boolean;
  canSend: boolean;
  canConfigure: boolean;
};

const ACTION_COLUMN: Record<PermissionAction, (row: FlagRow) => boolean> = {
  view: (row) => row.canView,
  create: (row) => row.canCreate,
  edit: (row) => row.canEdit,
  delete: (row) => row.canDelete,
  import: (row) => row.canImport,
  export: (row) => row.canExport,
  assign: (row) => row.canAssign,
  send: (row) => row.canSend,
  configure: (row) => row.canConfigure,
};

function humanize(value: string): string {
  if (value === 'ACCOUNTS') return 'Companies';
  const spaced = value.toLowerCase().replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    user: AuthUser,
    query: ListRolesDto,
  ): Promise<Paginated<RoleSummary>> {
    const page = query.page;
    const limit = query.limit;
    const and: Prisma.CompanyRoleWhereInput[] = [NOT_SUPER_ADMIN];
    if (query.search) {
      and.push({ name: { contains: query.search, mode: 'insensitive' } });
    }
    const where: Prisma.CompanyRoleWhereInput = {
      companyId: user.companyId,
      AND: and,
    };
    const orderBy: Prisma.CompanyRoleOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ name: 'asc' }]
        : query.sort === '-name'
          ? [{ name: 'desc' }]
          : [{ isSystem: 'desc' }, { name: 'asc' }];

    try {
      const [total, rows] = await Promise.all([
        this.prisma.companyRole.count({ where }),
        this.prisma.companyRole.findMany({
          where,
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
          include: LIST_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toSummary(row)),
        total,
        page,
        limit,
      };
    } catch (error) {
      throw this.fail('list', error);
    }
  }

  async get(user: AuthUser, id: string): Promise<RoleDetail> {
    try {
      const role = await this.findRole(this.prisma, user, id);
      if (!role || role.systemRole === SystemRole.SUPER_ADMIN) {
        throw new NotFoundException(MSG_NOT_FOUND);
      }
      return this.toDetail(role);
    } catch (error) {
      throw this.fail('get', error);
    }
  }

  async create(user: AuthUser, dto: CreateRoleDto): Promise<RoleDetail> {
    this.assertViewRule(dto.permissions);
    const attempt = (): Promise<RoleDetail> =>
      this.prisma.$transaction(async (tx) => {
        await this.assertNameFree(tx, user, dto.name);
        const code = await this.nextCode(tx, user.companyId, dto.name);
        const created = await tx.companyRole.create({
          data: {
            companyId: user.companyId,
            code,
            name: dto.name,
            description: dto.description || null,
            isSystem: false,
            systemRole: null,
            isDefault: false,
          },
        });
        await tx.rolePermission.createMany({
          data: this.toRows(user.companyId, created.id, dto.permissions),
        });
        const role = await this.findRole(tx, user, created.id);
        if (!role) throw new NotFoundException(MSG_NOT_FOUND);
        await this.audit.record(
          tx,
          { companyId: user.companyId, id: user.id },
          [
            {
              action: 'role.created',
              entityId: role.id,
              after: {
                name: role.name,
                permissions: this.entriesOf(role).map(snapshotPermission),
              },
            },
          ],
        );
        return this.toDetail(role);
      });
    try {
      let detail: RoleDetail;
      try {
        detail = await attempt();
      } catch (error) {
        const codeClash =
          hasCode(error, 'P2002') &&
          p2002Targets(error).some((t) => t.includes('code'));
        if (!codeClash) throw error;
        detail = await attempt();
      }
      return detail;
    } catch (error) {
      throw this.fail('create', error);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateRoleDto,
  ): Promise<RoleDetail> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockRole(tx, user, id);
        const existing = await this.findRole(tx, user, id);
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (existing.systemRole === SystemRole.SUPER_ADMIN) {
          throw new ForbiddenException(MSG_SUPER_ADMIN_CHANGE);
        }
        this.assertViewRule(dto.permissions);
        await this.assertNameFree(tx, user, dto.name, existing.id);

        await tx.companyRole.update({
          where: { id: existing.id },
          data: { name: dto.name, description: dto.description || null },
        });
        await tx.rolePermission.deleteMany({
          where: { roleId: existing.id, companyId: user.companyId },
        });
        await tx.rolePermission.createMany({
          data: this.toRows(user.companyId, existing.id, dto.permissions),
        });
        const role = await this.findRole(tx, user, existing.id);
        if (!role) throw new NotFoundException(MSG_NOT_FOUND);
        const diff = diffRole(this.stateOf(existing), this.stateOf(role));
        if (diff) {
          await this.audit.record(
            tx,
            { companyId: user.companyId, id: user.id },
            [{ action: 'role.updated', entityId: role.id, ...diff }],
          );
        }
        return this.toDetail(role);
      });
    } catch (error) {
      throw this.fail('update', error);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockRole(tx, user, id);
        const role = await this.findRole(tx, user, id);
        if (!role) throw new NotFoundException(MSG_NOT_FOUND);
        if (role.systemRole === SystemRole.SUPER_ADMIN) {
          throw new ForbiddenException(MSG_SUPER_ADMIN_DELETE);
        }
        if (role.isSystem) throw new ForbiddenException(MSG_BUILT_IN);
        if (role.isDefault) throw new ConflictException(MSG_DEFAULT);
        if (role._count.users > 0) {
          throw new ConflictException(this.moveUsersMessage(role._count.users));
        }
        try {
          await tx.companyRole.delete({ where: { id: role.id } });
        } catch (error) {
          if (hasCode(error, 'P2025')) {
            throw new NotFoundException(MSG_NOT_FOUND);
          }
          if (hasCode(error, 'P2003')) {
            throw new ConflictException(
              'Move its users to another role before deleting it.',
            );
          }
          throw error;
        }
        await this.audit.record(
          tx,
          { companyId: user.companyId, id: user.id },
          [
            {
              action: 'role.deleted',
              entityId: role.id,
              before: {
                name: role.name,
                code: role.code,
                permissions: this.entriesOf(role).map(snapshotPermission),
              },
            },
          ],
        );
        return { id: role.id };
      });
    } catch (error) {
      throw this.fail('remove', error);
    }
  }

  async makeDefault(user: AuthUser, id: string): Promise<RoleDetail> {
    try {
      const detail = await this.prisma.$transaction(async (tx) => {
        const role = await this.findRole(tx, user, id);
        if (!role || role.systemRole === SystemRole.SUPER_ADMIN) {
          throw new NotFoundException(MSG_NOT_FOUND);
        }
        if (!role.isDefault) {
          await lockCompany(tx, `${user.companyId}:role-default`);
          const previous = await tx.companyRole.findFirst({
            where: { companyId: user.companyId, isDefault: true },
            select: { id: true },
          });
          await tx.companyRole.updateMany({
            where: { companyId: user.companyId, isDefault: true },
            data: { isDefault: false },
          });
          await tx.companyRole.update({
            where: { id: role.id },
            data: { isDefault: true },
          });
          await this.audit.record(
            tx,
            { companyId: user.companyId, id: user.id },
            [
              {
                action: 'role.made_default',
                entityId: role.id,
                before: { roleId: previous?.id ?? null },
                after: { roleId: role.id },
              },
            ],
          );
        }
        const fresh = await this.findRole(tx, user, role.id);
        if (!fresh) throw new NotFoundException(MSG_NOT_FOUND);
        return this.toDetail(fresh);
      });
      return detail;
    } catch (error) {
      throw this.fail('makeDefault', error);
    }
  }

  /**
   * Roles the caller may assign to users. A Super Admin gets every company
   * role; anyone else gets roles that are not Super Admin and are no wider
   * than their own access.
   */
  async listAssignableRoles(user: AuthUser): Promise<AssignableRole[]> {
    try {
      const rows = await this.prisma.companyRole.findMany({
        where: { companyId: user.companyId },
        include: { permissions: true },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      });
      return rows
        .filter(
          (row) =>
            user.isSuperAdmin ||
            (row.systemRole !== SystemRole.SUPER_ADMIN &&
              !roleExceedsUser(user, this.entriesOf(row))),
        )
        .map((row) => ({
          id: row.id,
          name: row.name,
          systemRole: row.systemRole,
          isDefault: row.isDefault,
        }));
    } catch (error) {
      throw this.fail('listAssignableRoles', error);
    }
  }

  /** Minimal company-scoped lookup, so other modules never read role tables. */
  async findRoleRef(
    user: AuthUser,
    id: string,
  ): Promise<{ id: string; systemRole: SystemRole | null } | null> {
    try {
      return await this.prisma.companyRole.findFirst({
        where: { id, companyId: user.companyId },
        select: { id: true, systemRole: true },
      });
    } catch (error) {
      throw this.fail('findRoleRef', error);
    }
  }

  /**
   * Ids of the company's roles that hold every listed action on every listed
   * module. Super Admin always qualifies. Other modules never read role tables.
   */
  async roleIdsAllowing(
    companyId: string,
    modules: readonly PermissionModule[],
    actions: readonly PermissionAction[],
    db: Pick<Prisma.TransactionClient, 'companyRole'> = this.prisma,
    roleId?: string,
  ): Promise<string[]> {
    try {
      const rows = await db.companyRole.findMany({
        where: { companyId, id: roleId },
        select: {
          id: true,
          systemRole: true,
          permissions: {
            where: { module: { in: [...modules] } },
            select: {
              module: true,
              canView: true,
              canCreate: true,
              canEdit: true,
              canDelete: true,
              canImport: true,
              canExport: true,
              canAssign: true,
              canSend: true,
              canConfigure: true,
            },
          },
        },
      });
      return rows
        .filter(
          (row) =>
            row.systemRole === SystemRole.SUPER_ADMIN ||
            modules.every((module) => {
              const entry = row.permissions.find((p) => p.module === module);
              return (
                entry !== undefined &&
                actions.every((action) => ACTION_COLUMN[action](entry))
              );
            }),
        )
        .map((row) => row.id);
    } catch (error) {
      throw this.fail('roleIdsAllowing', error);
    }
  }

  async lockRoleAllowing(
    tx: Prisma.TransactionClient,
    companyId: string,
    roleId: string,
    modules: readonly PermissionModule[],
    actions: readonly PermissionAction[],
  ): Promise<boolean> {
    const [role] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "CompanyRole" WHERE "id" = ${roleId}::uuid
        AND "companyId" = ${companyId}::uuid FOR SHARE`;
    if (!role) return false;
    const eligible = await this.roleIdsAllowing(
      companyId,
      modules,
      actions,
      tx,
      role.id,
    );
    return eligible.length > 0;
  }

  // --- helpers -------------------------------------------------------------

  private findRole(
    db: Pick<Prisma.TransactionClient, 'companyRole'>,
    user: AuthUser,
    id: string,
  ): Promise<RoleRecord | null> {
    return db.companyRole.findFirst({
      where: { id, companyId: user.companyId },
      include: ROLE_INCLUDE,
    });
  }

  private moveUsersMessage(count: number): string {
    return `Move its ${count} ${count === 1 ? 'user' : 'users'} to another role before deleting it.`;
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error);
      if (targets.some((t) => t.includes('name'))) {
        return new ConflictException(MSG_DUPLICATE);
      }
      this.logger.warn(
        `[roles:${method}] unique conflict on ${targets.join(',') || 'unknown'}`,
      );
      return new ConflictException(MSG_SAVE_FAILED);
    }
    this.logger.error(`[roles:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_SAVE_FAILED);
  }

  private assertViewRule(permissions: RolePermissionDto[]): void {
    const fieldErrors: Record<string, string[]> = {};
    permissions.forEach((entry, index) => {
      if (
        entry.module === PermissionModule.ROLES &&
        PERMISSION_ACTIONS.some((action) => entry[action])
      ) {
        fieldErrors[`permissions.${index}.view`] = [MSG_ROLES_LOCKED];
        return;
      }
      if (
        entry.module === PermissionModule.AUDIT_LOG &&
        (entry.scope !== PermissionScope.COMPANY ||
          PERMISSION_ACTIONS.some(
            (action) => action !== 'view' && entry[action],
          ))
      ) {
        fieldErrors[`permissions.${index}.view`] = [MSG_AUDIT_VIEW_ONLY];
        return;
      }
      if (
        entry.module === PermissionModule.INTEGRATIONS &&
        (entry.scope !== PermissionScope.COMPANY ||
          PERMISSION_ACTIONS.some(
            (action) =>
              action !== 'view' && action !== 'configure' && entry[action],
          ))
      ) {
        fieldErrors[`permissions.${index}.view`] = [MSG_INTEGRATIONS_ONLY];
        return;
      }
      const otherOn = PERMISSION_ACTIONS.some(
        (action) => action !== 'view' && entry[action],
      );
      if (otherOn && !entry.view) {
        fieldErrors[`permissions.${index}.view`] = [
          `${humanize(entry.module)} needs View when other actions are on.`,
        ];
      }
    });
    const first = Object.values(fieldErrors)[0]?.[0];
    if (first) {
      throw new BadRequestException({ message: first, fieldErrors });
    }
  }

  private async assertNameFree(
    db: Pick<Prisma.TransactionClient, 'companyRole'>,
    user: AuthUser,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await db.companyRole.findFirst({
      where: {
        companyId: user.companyId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException(MSG_DUPLICATE);
  }

  private async nextCode(
    db: Pick<Prisma.TransactionClient, 'companyRole'>,
    companyId: string,
    name: string,
  ): Promise<string> {
    let base = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (base === '' || !/^[A-Z]/.test(base))
      base = `ROLE_${base}`.replace(/_$/, '');
    base = base.slice(0, CODE_MAX_LENGTH).replace(/_+$/, '');
    const existing = await db.companyRole.findMany({
      where: { companyId, code: { startsWith: base } },
      select: { code: true },
    });
    const taken = new Set(existing.map((row) => row.code));
    for (const systemRole of Object.values(SystemRole)) taken.add(systemRole);
    if (!taken.has(base)) return base;
    for (let n = 2; ; n += 1) {
      const candidate = `${base}_${n}`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  private toRows(
    companyId: string,
    roleId: string,
    permissions: RolePermissionDto[],
  ): Prisma.RolePermissionCreateManyInput[] {
    return permissions.map((entry) => {
      if (entry.module === PermissionModule.ROLES) {
        // Not configurable: always saved all-false at OWN.
        return {
          companyId,
          roleId,
          module: entry.module,
          scope: PermissionScope.OWN,
          canView: false,
          canCreate: false,
          canEdit: false,
          canDelete: false,
          canImport: false,
          canExport: false,
          canAssign: false,
          canSend: false,
          canConfigure: false,
        };
      }
      return {
        companyId,
        roleId,
        module: entry.module,
        scope: entry.scope,
        canView: entry.view,
        canCreate: entry.create,
        canEdit: entry.edit,
        canDelete: entry.delete,
        canImport: entry.import,
        canExport: entry.export,
        canAssign: entry.assign,
        canSend: entry.send,
        canConfigure: entry.configure,
      };
    });
  }

  private entriesOf(
    role: Pick<RoleRecord, 'permissions'>,
  ): RolePermissionEntry[] {
    const byModule = new Map(role.permissions.map((row) => [row.module, row]));
    return PERMISSION_MODULES.map((module): RolePermissionEntry => {
      const row = byModule.get(module);
      return {
        module,
        scope:
          row?.scope ??
          (module === PermissionModule.AUDIT_LOG ||
          module === PermissionModule.INTEGRATIONS
            ? PermissionScope.COMPANY
            : PermissionScope.OWN),
        view: row?.canView ?? false,
        create: row?.canCreate ?? false,
        edit: row?.canEdit ?? false,
        delete: row?.canDelete ?? false,
        import: row?.canImport ?? false,
        export: row?.canExport ?? false,
        assign: row?.canAssign ?? false,
        send: row?.canSend ?? false,
        configure: row?.canConfigure ?? false,
      };
    });
  }

  private stateOf(role: RoleRecord): RoleState {
    return {
      name: role.name,
      description: role.description,
      permissions: this.entriesOf(role).map(snapshotPermission),
    };
  }

  /** Row lock, so the matrix read next is the one the write replaces. */
  private async lockRole(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "CompanyRole" WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid FOR NO KEY UPDATE`;
  }

  private toSummary(role: RoleListRecord): RoleSummary {
    const userCount = role._count.users;

    const editable = true;
    let deletable = true;
    let lockReason: string | null = null;

    if (role.isSystem) {
      deletable = false;
      lockReason = MSG_BUILT_IN;
    } else if (userCount > 0) {
      deletable = false;
      lockReason = this.moveUsersMessage(userCount);
    } else if (role.isDefault) {
      deletable = false;
      lockReason = MSG_DEFAULT;
    }

    return {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      systemRole: role.systemRole,
      isSystem: role.isSystem,
      isDefault: role.isDefault,
      userCount,
      updatedAt: role.updatedAt.toISOString(),
      editable,
      deletable,
      lockReason,
    };
  }

  private toDetail(role: RoleRecord): RoleDetail {
    return { ...this.toSummary(role), permissions: this.entriesOf(role) };
  }
}
