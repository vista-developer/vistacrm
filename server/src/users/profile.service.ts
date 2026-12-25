import {
  BadRequestException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { PERSON_REF_SELECT } from '../common/person-ref';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { UserAvatarsService } from './user-avatars.service';
import type { UploadedAvatarFile } from './users-avatar.types';
import type { MyProfile } from './users.types';

const MSG_NOTHING = 'Nothing to update';
const MSG_LOAD_FAILED = 'Failed to load your profile';
const MSG_SAVE_FAILED = 'Failed to save your profile';
const MSG_NOT_FOUND = 'User not found';

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  emailSignature: true,
  createdAt: true,
  updatedAt: true,
  avatar: { select: { id: true } },
  companyRole: { select: { id: true, name: true, systemRole: true } },
  team: { select: { id: true, name: true } },
  reportingManager: { select: PERSON_REF_SELECT },
} satisfies Prisma.UserSelect;

type ProfileRow = Prisma.UserGetPayload<{ select: typeof PROFILE_SELECT }>;

function toProfile(row: ProfileRow): MyProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar: row.avatar,
    emailSignature: row.emailSignature,
    role: {
      id: row.companyRole.id,
      name: row.companyRole.name,
      systemRole: row.companyRole.systemRole,
    },
    team: row.team,
    reportingManager: row.reportingManager,
    memberSince: row.createdAt.toISOString(),
    // Plan 28d, Q1: the name is admin-only.
    canEditName: false,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The signed-in person's own profile (plan 28d, 5.2): the target is always
 * the caller, so no scope question arises.
 */
@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly avatars: UserAvatarsService,
  ) {}

  async get(user: AuthUser): Promise<MyProfile> {
    try {
      return await this.read(this.prisma, user);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async update(user: AuthUser, dto: UpdateMyProfileDto): Promise<MyProfile> {
    if (dto.emailSignature === undefined) {
      throw new BadRequestException(MSG_NOTHING);
    }
    const signature = dto.emailSignature;
    try {
      return await this.inTransaction(async (tx) => {
        await this.lock(tx, user);
        const current = await tx.user.findFirst({
          where: { id: user.id, companyId: user.companyId },
          select: { emailSignature: true },
        });
        if (current === null) throw new NotFoundException(MSG_NOT_FOUND);
        const diff = diffFields(
          ['emailSignature'],
          { emailSignature: current.emailSignature },
          { emailSignature: signature },
        );
        if (diff !== null) {
          await tx.user.update({
            where: { id: user.id },
            data: { emailSignature: signature },
            select: { id: true },
          });
          await this.audit.record(tx, user, [
            { action: 'user.updated', entityId: user.id, ...diff },
          ]);
          this.logger.log(
            `[profile:update] user=${user.id} changes=emailSignature`,
          );
        }
        return this.read(tx, user);
      });
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async uploadAvatar(
    user: AuthUser,
    file: UploadedAvatarFile | undefined,
  ): Promise<MyProfile> {
    const prepared = await this.avatars.prepare(user.companyId, user.id, file);
    try {
      const oldKey = await this.inTransaction(async (tx) => {
        await this.lock(tx, user);
        return this.avatars.replaceWithin(tx, user, prepared);
      });
      await this.avatars.removeContent(oldKey);
      this.logger.log(`[profile:uploadAvatar] user=${user.id} changed`);
      return await this.read(this.prisma, user);
    } catch (error) {
      const survivor = await this.avatars.abandon(user.companyId, prepared);
      if (survivor !== null) return await this.get(user);
      throw this.fail('uploadAvatar', error, MSG_SAVE_FAILED);
    }
  }

  async removeAvatar(user: AuthUser): Promise<MyProfile> {
    try {
      const oldKey = await this.inTransaction(async (tx) => {
        await this.lock(tx, user);
        return this.avatars.removeWithin(tx, user, user.id);
      });
      await this.avatars.removeContent(oldKey);
      if (oldKey !== null) {
        this.logger.log(`[profile:removeAvatar] user=${user.id} removed`);
      }
      return await this.read(this.prisma, user);
    } catch (error) {
      throw this.fail('removeAvatar', error, MSG_SAVE_FAILED);
    }
  }

  private async read(
    db: Pick<Prisma.TransactionClient, 'user'>,
    user: AuthUser,
  ): Promise<MyProfile> {
    const row = await db.user.findFirst({
      where: { id: user.id, companyId: user.companyId },
      select: PROFILE_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return toProfile(row);
  }

  private async lock(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    user: AuthUser,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid AND "companyId" = ${user.companyId}::uuid FOR NO KEY UPDATE`;
  }

  private inTransaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma
      .$transaction(run, DEFAULT_TX_OPTIONS)
      .catch((error: unknown) => {
        if (!isDeadlock(error)) throw error;
        return this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      });
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[profile:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
