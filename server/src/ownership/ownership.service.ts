import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import {
  BULK_TX_OPTIONS,
  HANDOVER_BATCH_SIZE,
  HANDOVER_ENTITIES,
  type HandoverEntity,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { FollowUpsService } from '../follow-ups/follow-ups.service';
import { DealsService } from '../deals/deals.service';
import { LeadsService } from '../leads/leads.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type { HandOverDto, ReassignRecordsDto } from './dto/ownership.dto';
import {
  noRecordsMoved,
  type HandOverResult,
  type OwnedRecords,
  type OwnedSummary,
  type ReassignResult,
} from './ownership.types';

function canAssign(user: AuthUser, module: HandoverEntity): boolean {
  return (
    hasPermission(user, module, 'view') && hasPermission(user, module, 'assign')
  );
}

@Injectable()
export class OwnershipService {
  private readonly logger = new Logger(OwnershipService.name);
  private readonly domains: Record<HandoverEntity, OwnedRecords>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    accounts: AccountsService,
    private readonly contacts: ContactsService,
    leads: LeadsService,
    deals: DealsService,
    private readonly followUps: FollowUpsService,
  ) {
    this.domains = {
      ACCOUNTS: accounts,
      CONTACTS: contacts,
      LEADS: leads,
      DEALS: deals,
      TASKS: followUps,
    };
  }

  async reassign(
    user: AuthUser,
    dto: ReassignRecordsDto,
  ): Promise<ReassignResult> {
    const { entity, newOwnerId, withContacts, records } = dto;
    if (!canAssign(user, entity))
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    if (withContacts && entity !== 'ACCOUNTS') {
      throw fieldError(
        'withContacts',
        'Only companies can move with their contacts',
      );
    }
    if (withContacts && !canAssign(user, 'CONTACTS')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    const result = await this.write(async (tx) => {
      await this.users.lockAssignee(
        tx,
        user,
        newOwnerId,
        withContacts ? [entity, 'CONTACTS'] : [entity],
      );
      const { moved, skipped } = await this.domains[entity].reassign(
        tx,
        user,
        records,
        newOwnerId,
        'DIRECT',
      );
      if (moved.length === 0) throw noRecordsMoved(entity, skipped);
      const contactsMoved = withContacts
        ? await this.contacts.reassignWithAccounts(tx, user, moved, newOwnerId)
        : [];
      // The previous owner's open follow-ups follow the records (plan 15, 5.7).
      await this.followUps.followRecords(tx, user, entity, moved, newOwnerId);
      if (contactsMoved.length > 0) {
        await this.followUps.followRecords(
          tx,
          user,
          'CONTACTS',
          contactsMoved,
          newOwnerId,
        );
      }
      return {
        moved: moved.length,
        contactsMoved: contactsMoved.length,
        skipped,
      };
    });
    this.logger.log(
      `[ownership:reassign] actor=${user.id} entity=${entity} to=${newOwnerId} moved=${result.moved} contacts=${result.contactsMoved} skipped=${result.skipped.length}`,
    );
    return result;
  }

  async handOver(
    user: AuthUser,
    { entity, fromUserId, newOwnerId }: HandOverDto,
  ): Promise<HandOverResult> {
    if (!canAssign(user, entity))
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    if (fromUserId === newOwnerId)
      throw fieldError('newOwnerId', 'Choose someone else');
    if (!isInScope(user, entity, fromUserId))
      throw new NotFoundException('User not found');

    const domain = this.domains[entity];
    const result = await this.write(async (tx) => {
      await this.users.assertOwnershipSource(tx, user.companyId, fromUserId);
      await this.users.lockAssignee(tx, user, newOwnerId, [entity]);
      const ids = await domain.ownedIds(
        tx,
        user,
        fromUserId,
        HANDOVER_BATCH_SIZE,
      );
      const { moved } = await domain.reassign(
        tx,
        user,
        ids.map((id) => ({ id, ownerId: fromUserId })),
        newOwnerId,
        'HANDOVER',
      );
      if (entity !== 'TASKS') {
        await this.followUps.followRecords(tx, user, entity, moved, newOwnerId);
      }
      const remaining = await domain.countOwned(tx, user, fromUserId);
      return { moved: moved.length, remaining };
    });
    this.logger.log(
      `[ownership:handOver] actor=${user.id} entity=${entity} from=${fromUserId} to=${newOwnerId} moved=${result.moved} remaining=${result.remaining}`,
    );
    return result;
  }

  async ownedSummary(user: AuthUser, ownerId: string): Promise<OwnedSummary> {
    const visible = HANDOVER_ENTITIES.filter(
      (entity) =>
        hasPermission(user, entity, 'view') && isInScope(user, entity, ownerId),
    );
    const items = await Promise.all(
      visible.map(async (entity) => ({
        entity,
        count: await this.domains[entity].countOwned(
          this.prisma,
          user,
          ownerId,
        ),
        canMove: canAssign(user, entity),
      })),
    );
    return { items, complete: visible.length === HANDOVER_ENTITIES.length };
  }

  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma
        .$transaction(operation, BULK_TX_OPTIONS)
        .catch((error: unknown) => {
          if (!isDeadlock(error)) throw error;
          return this.prisma.$transaction(operation, BULK_TX_OPTIONS);
        });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isDeadlock(error))
        throw new ConflictException(
          'These records are being changed right now. Try again',
        );
      this.logger.error(`[ownership:write] ${describeError(error)}`);
      throw new InternalServerErrorException('Failed to reassign records');
    }
  }
}
