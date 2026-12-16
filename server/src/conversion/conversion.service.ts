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
import { ActivitiesService } from '../activities/activities.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { hasPermission } from '../common/authorization/has-permission';
import { BULK_TX_OPTIONS } from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { Prisma, PermissionModule } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import type { ConversionRef, LeadDetail } from '../leads/leads.types';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type { ConvertLeadDto, ListLeadConversionsDto } from './conversion.dto';

const MSG_OTHER_PERSON_DEAL =
  "You can't create a deal for another person. Turn off the deal, or ask an admin to convert this lead";
const MSG_OTHER_PERSON =
  "You can't create records for another person. Choose an existing company and contact, or ask an admin to convert this lead";

@Injectable()
export class ConversionService {
  private readonly logger = new Logger(ConversionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly leads: LeadsService,
    private readonly accounts: AccountsService,
    private readonly contacts: ContactsService,
    private readonly activities: ActivitiesService,
    private readonly attachments: AttachmentsService,
    private readonly users: UsersService,
    private readonly deals: DealsService,
  ) {}

  async list(
    user: AuthUser,
    query: ListLeadConversionsDto,
  ): Promise<Paginated<ConversionRef>> {
    if (!hasPermission(user, 'LEADS', 'view'))
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    try {
      const found = await this.findConversionTarget(user, query);
      if (!found)
        throw new NotFoundException(
          query.entity === 'ACCOUNTS'
            ? 'Company not found'
            : query.entity === 'CONTACTS'
              ? 'Contact not found'
              : 'Deal not found',
        );
      return await this.leads.listConversions(
        user,
        query.entity === 'ACCOUNTS'
          ? { convertedAccountId: query.id }
          : query.entity === 'CONTACTS'
            ? { convertedContactId: query.id }
            : { convertedDealId: query.id },
        query.page,
        query.limit,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `[conversion:list] actor=${user.id} entity=${query.entity} id=${query.id} ${this.safeError(error)}`,
      );
      throw new InternalServerErrorException('Could not load conversions');
    }
  }

  private findConversionTarget(
    user: AuthUser,
    query: ListLeadConversionsDto,
  ): Promise<ConversionRef | null> {
    switch (query.entity) {
      case 'ACCOUNTS':
        return this.accounts.conversionRef(this.prisma, user, query.id);
      case 'CONTACTS':
        return this.contacts.conversionRef(this.prisma, user, query.id);
      case 'DEALS':
        return this.deals.conversionRef(this.prisma, user, query.id);
      default: {
        const unreachable: never = query.entity;
        return unreachable;
      }
    }
  }

  async convert(
    user: AuthUser,
    id: string,
    dto: ConvertLeadDto,
  ): Promise<LeadDetail> {
    if (
      !hasPermission(user, 'LEADS', 'view') ||
      !hasPermission(user, 'LEADS', 'edit')
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const convert = (tx: Prisma.TransactionClient) =>
        this.convertWithin(tx, user, id, dto);
      const changed = await this.prisma
        .$transaction(convert, BULK_TX_OPTIONS)
        .catch((error: unknown) => {
          if (!isDeadlock(error)) throw error;
          return this.prisma.$transaction(convert, BULK_TX_OPTIONS);
        });
      if (changed)
        this.logger.log(`[conversion:lead] actor=${user.id} lead=${id}`);
      return await this.leads.get(user, id);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (hasCode(error, 'P2002')) {
        const targets = p2002Targets(error).join(' ');
        if (targets.includes('normalizedEmail'))
          throw fieldError(
            'email',
            'This email belongs to an existing contact. Select a matching contact or use a different email.',
          );
        if (targets.includes('normalizedDomain'))
          throw fieldError(
            'website',
            'This website belongs to an existing company. Select a matching company or use a different website.',
          );
        throw new ConflictException(
          'A matching record was created during conversion. Refresh and try again.',
        );
      }
      if (isDeadlock(error))
        throw new ConflictException(
          'These records are being changed right now. Try again.',
        );
      this.logger.error(
        `[conversion:lead] lead=${id} ${this.safeError(error)}`,
      );
      throw new InternalServerErrorException('Could not convert the lead');
    }
  }

  private async convertWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    dto: ConvertLeadDto,
  ): Promise<boolean> {
    const before = await this.leads.conversionState(tx, user, id);
    if (before.status === 'CONVERTED') return false;
    this.assertQualified(before);
    if (Boolean(dto.accountId) === Boolean(dto.newAccount))
      throw fieldError(
        'accountId',
        'Choose an existing company or create a new one',
      );
    if (Boolean(dto.contactId) === Boolean(dto.newContact))
      throw fieldError(
        'contactId',
        'Choose an existing contact or create a new one',
      );

    const creates: PermissionModule[] = [];
    if (dto.newAccount) creates.push('ACCOUNTS');
    if (dto.newContact) creates.push('CONTACTS');
    if (dto.newDeal) creates.push('DEALS');
    for (const module of ['ACCOUNTS', 'CONTACTS'] as const) {
      if (
        !hasPermission(user, module, 'view') ||
        (creates.includes(module) && !hasPermission(user, module, 'create'))
      ) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      if (
        creates.includes(module) &&
        before.ownerId !== user.id &&
        !hasPermission(user, module, 'assign')
      ) {
        throw new ForbiddenException(MSG_OTHER_PERSON);
      }
    }
    if (dto.newDeal) {
      if (
        !hasPermission(user, 'DEALS', 'view') ||
        !hasPermission(user, 'DEALS', 'create')
      ) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      if (
        before.ownerId !== user.id &&
        !hasPermission(user, 'DEALS', 'assign')
      ) {
        throw new ForbiddenException(MSG_OTHER_PERSON_DEAL);
      }
    }
    if (creates.length) {
      try {
        await this.users.lockAssignee(
          tx,
          user,
          before.ownerId,
          creates,
          'ownerId',
        );
      } catch (error) {
        if (!(error instanceof HttpException) || error.getStatus() !== 400)
          throw error;
        throw fieldError(
          'ownerId',
          'Reassign this lead to someone eligible for the new records before converting it',
        );
      }
    }
    const locked = await this.leads.lockForConversion(tx, user, id);
    if (locked.status === 'CONVERTED') return false;
    this.assertQualified(locked);
    if (creates.length && locked.ownerId !== before.ownerId) {
      throw new ConflictException(
        'The lead assignment changed. Refresh and try again.',
      );
    }

    let accountId: string;
    if (dto.newAccount) {
      accountId = (
        await this.accounts.createWithin(
          tx,
          user,
          dto.newAccount,
          locked.ownerId,
        )
      ).id;
    } else if (dto.accountId) {
      accountId = (await this.accounts.lockForLink(tx, user, dto.accountId)).id;
    } else {
      throw fieldError(
        'accountId',
        'Choose an existing company or create a new one',
      );
    }
    let contactId: string;
    if (dto.newContact) {
      contactId = (
        await this.contacts.createWithin(
          tx,
          user,
          { ...dto.newContact, accountId },
          locked.ownerId,
        )
      ).id;
    } else if (dto.contactId) {
      contactId = dto.contactId.toLowerCase();
      await this.contacts.useForConversion(tx, user, contactId, accountId);
    } else {
      throw fieldError(
        'contactId',
        'Choose an existing contact or create a new one',
      );
    }

    // Only a first conversion gets here, so a retry never creates a deal.
    let dealId: string | undefined;
    if (dto.newDeal) {
      dealId = (
        await this.deals.createWithin(
          tx,
          user,
          { ...dto.newDeal, accountId, primaryContactId: contactId },
          locked.ownerId,
        )
      ).id;
    }

    await this.activities.linkLeadConversion(
      tx,
      user,
      id,
      accountId,
      contactId,
    );
    await this.attachments.linkLeadConversion(
      tx,
      user,
      id,
      accountId,
      contactId,
    );
    if (dealId === undefined) {
      await this.leads.completeConversion(tx, user, id, accountId, contactId);
    } else {
      await this.leads.completeConversion(
        tx,
        user,
        id,
        accountId,
        contactId,
        dealId,
      );
    }
    return true;
  }

  /** Error name (and Prisma code) only: messages and stacks can quote record data. */
  private safeError(error: unknown): string {
    if (!(error instanceof Error)) return 'unknown error';
    return error.name.startsWith('PrismaClient')
      ? describeError(error)
      : error.name;
  }

  private assertQualified(lead: {
    status: string;
    archivedAt: Date | null;
  }): void {
    if (lead.archivedAt)
      throw new ConflictException('Unarchive this lead before converting it');
    if (lead.status !== 'QUALIFIED')
      throw new ConflictException('Only qualified leads can be converted');
  }
}
