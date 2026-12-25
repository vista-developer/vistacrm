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
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTeamDto } from './dto/create-team.dto';
import type { ListTeamsDto } from './dto/list-teams.dto';
import type { SetTeamMembersDto } from './dto/set-team-members.dto';
import type { UpdateTeamDto } from './dto/update-team.dto';
import { UsersAccessService, type ManageAccess } from './users-access.service';
import { hasCode, lockCompany, p2002Targets } from '../common/db-helpers';
import type { Paginated, TeamDetail, TeamSummary } from './users.types';

const MSG_TEAM_NOT_FOUND = 'Team not found';
const MSG_USER_NOT_FOUND = 'User not found';
const MSG_MANAGER_NOT_FOUND = 'Team manager not found';
const MSG_MANAGER_INACTIVE = 'Team manager must be an active user';
const MSG_MANAGER_SELF_NON_SA = 'You cannot make yourself a team manager.';
const MSG_MEMBER_INACTIVE = 'Only active users can be added';
const MSG_MEMBER_NOT_MANAGEABLE =
  'You cannot manage one or more of these users.';
const MSG_MANAGER_NOT_MANAGEABLE = 'You cannot manage this team manager.';
const MSG_TEAM_IN_USE =
  'This team is still in use and cannot be deleted. Remove its dependencies first.';
const MSG_DUPLICATE = 'A team with this name already exists.';
const MSG_NOTHING = 'Nothing to update';
const MSG_SAVE_FAILED = 'Failed to save team';
const MSG_LOAD_FAILED = 'Failed to load teams';

const TEAM_INCLUDE = {
  manager: {
    select: {
      id: true,
      name: true,
      isActive: true,
      companyRoleId: true,
      avatar: { select: { id: true } },
    },
  },
  _count: { select: { members: true } },
} satisfies Prisma.TeamInclude;

const TEAM_DETAIL_INCLUDE = {
  ...TEAM_INCLUDE,
  members: {
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      companyRoleId: true,
      companyRole: { select: { name: true } },
      avatar: { select: { id: true } },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.TeamInclude;

type TeamRecord = Prisma.TeamGetPayload<{ include: typeof TEAM_INCLUDE }>;
type TeamDetailRecord = Prisma.TeamGetPayload<{
  include: typeof TEAM_DETAIL_INCLUDE;
}>;

type CandidateUser = {
  id: string;
  isActive: boolean;
  companyRoleId: string;
};

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: UsersAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(
    user: AuthUser,
    query: ListTeamsDto,
  ): Promise<Paginated<TeamSummary>> {
    const where: Prisma.TeamWhereInput = {
      companyId: user.companyId,
      ...this.access.teamScopeWhere(user),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.team.count({ where }),
        this.prisma.team.findMany({
          where,
          orderBy: [
            { name: query.sort === '-name' ? 'desc' : 'asc' },
            { id: 'asc' },
          ],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: TEAM_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toSummary(user, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<TeamDetail> {
    try {
      const access = await this.access.getAccess(user);
      const team = await this.loadTeam(this.prisma, user, id);
      return this.toDetail(user, access, team);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async create(user: AuthUser, dto: CreateTeamDto): Promise<TeamDetail> {
    try {
      const access = await this.access.getAccess(user);
      const detail = await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        await this.assertNameFree(tx, user, dto.name);
        await this.resolveManager(tx, user, access, dto.managerId);
        const memberIds = dto.memberIds ?? [];
        await this.resolveAddedMembers(tx, user, access, memberIds);

        const team = await tx.team.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            managerId: dto.managerId,
          },
          select: { id: true },
        });
        if (memberIds.length > 0) {
          await tx.user.updateMany({
            where: { id: { in: memberIds }, companyId: user.companyId },
            data: { teamId: team.id },
          });
        }
        await this.audit.record(tx, this.actor(user), [
          {
            action: 'team.created',
            entityId: team.id,
            after: { name: dto.name, managerId: dto.managerId },
          },
          ...(memberIds.length > 0
            ? [
                {
                  action: 'team.members_changed' as const,
                  entityId: team.id,
                  after: { added: memberIds, removed: [] },
                },
              ]
            : []),
        ]);
        this.logger.log(`[teams:create] actor=${user.id} team=${team.id}`);
        return this.toDetail(
          user,
          access,
          await this.loadTeamOrThrow(tx, user, team.id, false),
        );
      });
      return detail;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateTeamDto,
  ): Promise<TeamDetail> {
    if (dto.name === undefined && dto.managerId === undefined) {
      throw new BadRequestException(MSG_NOTHING);
    }
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const team = await this.loadTeam(tx, user, id);
        const data: Prisma.TeamUncheckedUpdateInput = {};
        if (dto.name !== undefined && dto.name !== team.name) {
          await this.assertNameFree(tx, user, dto.name, team.id);
          data.name = dto.name;
        }
        if (dto.managerId !== undefined && dto.managerId !== team.managerId) {
          if (!this.access.canManage(access, team.manager.companyRoleId)) {
            throw new ForbiddenException(MSG_MANAGER_NOT_MANAGEABLE);
          }
          await this.resolveManager(tx, user, access, dto.managerId);
          data.managerId = dto.managerId;
        }
        if (Object.keys(data).length > 0) {
          await tx.team.update({ where: { id: team.id }, data });
          const diff = diffFields(['name', 'managerId'], team, data);
          if (diff) {
            await this.audit.record(tx, this.actor(user), [
              { action: 'team.updated', entityId: team.id, ...diff },
            ]);
          }
          this.logger.log(
            `[teams:update] actor=${user.id} team=${team.id} changes=${Object.keys(data).join(',')}`,
          );
        }
        return this.toDetail(
          user,
          access,
          await this.loadTeamOrThrow(tx, user, team.id, false),
        );
      });
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  /** Full replace of the team's members, limited to users the caller can see. */
  async setMembers(
    user: AuthUser,
    id: string,
    dto: SetTeamMembersDto,
  ): Promise<TeamDetail> {
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const team = await this.loadTeam(tx, user, id);
        const current = await tx.user.findMany({
          where: { teamId: team.id, companyId: user.companyId },
          select: { id: true, isActive: true, companyRoleId: true },
        });
        const currentIds = new Set(current.map((member) => member.id));
        const desired = new Set(dto.userIds);

        const added = dto.userIds.filter((userId) => !currentIds.has(userId));
        const removed = current.filter((member) => !desired.has(member.id));

        await this.resolveAddedMembers(tx, user, access, added);
        if (
          removed.some(
            (member) => !this.access.canManage(access, member.companyRoleId),
          )
        ) {
          throw new ForbiddenException(MSG_MEMBER_NOT_MANAGEABLE);
        }

        if (added.length > 0) {
          await tx.user.updateMany({
            where: { id: { in: added }, companyId: user.companyId },
            data: { teamId: team.id },
          });
        }
        if (removed.length > 0) {
          await tx.user.updateMany({
            where: {
              id: { in: removed.map((member) => member.id) },
              companyId: user.companyId,
              teamId: team.id,
            },
            data: { teamId: null },
          });
        }
        if (added.length > 0 || removed.length > 0) {
          await this.audit.record(tx, this.actor(user), [
            {
              action: 'team.members_changed',
              entityId: team.id,
              after: { added, removed: removed.map((member) => member.id) },
            },
          ]);
        }
        this.logger.log(
          `[teams:setMembers] actor=${user.id} team=${team.id} added=${added.length} removed=${removed.length}`,
        );
        return this.toDetail(
          user,
          access,
          await this.loadTeamOrThrow(tx, user, team.id, false),
        );
      });
    } catch (error) {
      throw this.fail('setMembers', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      const access = await this.access.getAccess(user);
      return await this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, user.companyId);
        const team = await this.loadTeam(tx, user, id);
        if (!this.access.canManage(access, team.manager.companyRoleId)) {
          throw new ForbiddenException(MSG_MANAGER_NOT_MANAGEABLE);
        }
        try {
          await tx.team.delete({ where: { id: team.id } });
        } catch (error) {
          if (hasCode(error, 'P2025')) {
            throw new NotFoundException(MSG_TEAM_NOT_FOUND);
          }
          if (hasCode(error, 'P2003')) {
            throw new ConflictException(MSG_TEAM_IN_USE);
          }
          throw error;
        }
        await this.audit.record(tx, this.actor(user), [
          {
            action: 'team.deleted',
            entityId: team.id,
            before: {
              name: team.name,
              managerId: team.managerId,
              memberIds: team.members.map((member) => member.id),
            },
          },
        ]);
        this.logger.log(`[teams:remove] actor=${user.id} team=${team.id}`);
        return { id: team.id };
      });
    } catch (error) {
      throw this.fail('remove', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -------------------------------------------------------------

  private actor(user: AuthUser): { companyId: string; id: string } {
    return { companyId: user.companyId, id: user.id };
  }

  private loadTeam(
    db: Pick<Prisma.TransactionClient, 'team'>,
    user: AuthUser,
    id: string,
  ): Promise<TeamDetailRecord> {
    return this.loadTeamOrThrow(db, user, id, true);
  }

  private async loadTeamOrThrow(
    db: Pick<Prisma.TransactionClient, 'team'>,
    user: AuthUser,
    id: string,
    scoped: boolean,
  ): Promise<TeamDetailRecord> {
    const team = await db.team.findFirst({
      where: {
        id,
        companyId: user.companyId,
        ...(scoped ? this.access.teamScopeWhere(user) : {}),
      },
      include: TEAM_DETAIL_INCLUDE,
    });
    if (!team) throw new NotFoundException(MSG_TEAM_NOT_FOUND);
    return team;
  }

  private async assertNameFree(
    db: Pick<Prisma.TransactionClient, 'team'>,
    user: AuthUser,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await db.team.findFirst({
      where: {
        companyId: user.companyId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException(MSG_DUPLICATE);
  }

  private async resolveManager(
    db: Pick<Prisma.TransactionClient, 'user'>,
    user: AuthUser,
    access: ManageAccess,
    managerId: string,
  ): Promise<void> {
    const manager: CandidateUser | null = await db.user.findFirst({
      where: { id: managerId, companyId: user.companyId },
      select: { id: true, isActive: true, companyRoleId: true },
    });
    if (!manager || !isInScope(user, PermissionModule.USERS, manager.id)) {
      throw new NotFoundException(MSG_MANAGER_NOT_FOUND);
    }
    if (!user.isSuperAdmin && manager.id === user.id) {
      throw new ForbiddenException(MSG_MANAGER_SELF_NON_SA);
    }
    if (!this.access.canManage(access, manager.companyRoleId)) {
      throw new ForbiddenException(MSG_MANAGER_NOT_MANAGEABLE);
    }
    if (!manager.isActive) throw new BadRequestException(MSG_MANAGER_INACTIVE);
  }

  /** Added members must exist, be in scope, active and manageable. */
  private async resolveAddedMembers(
    db: Pick<Prisma.TransactionClient, 'user'>,
    user: AuthUser,
    access: ManageAccess,
    userIds: string[],
  ): Promise<void> {
    if (userIds.length === 0) return;
    const found: CandidateUser[] = await db.user.findMany({
      where: { id: { in: userIds }, companyId: user.companyId },
      select: { id: true, isActive: true, companyRoleId: true },
    });
    if (
      found.length !== userIds.length ||
      found.some(
        (member) => !isInScope(user, PermissionModule.USERS, member.id),
      )
    ) {
      throw new NotFoundException(MSG_USER_NOT_FOUND);
    }
    if (found.some((member) => !member.isActive)) {
      throw new BadRequestException(MSG_MEMBER_INACTIVE);
    }
    if (
      found.some(
        (member) => !this.access.canManage(access, member.companyRoleId),
      )
    ) {
      throw new ForbiddenException(MSG_MEMBER_NOT_MANAGEABLE);
    }
  }

  private toSummary(user: AuthUser, team: TeamRecord): TeamSummary {
    return {
      id: team.id,
      name: team.name,
      manager: {
        id: team.manager.id,
        name: team.manager.name,
        isActive: team.manager.isActive,
        avatar: team.manager.avatar,
      },
      memberCount: team._count.members,
      updatedAt: team.updatedAt.toISOString(),
      actions: {
        edit: hasPermission(user, PermissionModule.USERS, 'edit'),
        delete: hasPermission(user, PermissionModule.USERS, 'delete'),
      },
    };
  }

  private toDetail(
    user: AuthUser,
    access: ManageAccess,
    team: TeamDetailRecord,
  ): TeamDetail {
    return {
      ...this.toSummary(user, team),
      members: team.members.map((member) => ({
        id: member.id,
        name: member.name,
        isActive: member.isActive,
        avatar: member.avatar,
        email: member.email,
        roleName: member.companyRole.name,
        manageable: this.access.canManage(access, member.companyRoleId),
      })),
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
      if (targets.some((t) => t.includes('name'))) {
        return new ConflictException(MSG_DUPLICATE);
      }
      this.logger.warn(
        `[teams:${method}] unique conflict on ${targets.join(',') || 'unknown'}`,
      );
      return new ConflictException(fallbackMessage);
    }
    this.logger.error(`[teams:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
