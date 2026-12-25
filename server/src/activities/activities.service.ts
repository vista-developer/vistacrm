import { PERSON_REF_SELECT } from '../common/person-ref';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService, type HistoryResolvers } from '../audit/audit.service';
import type {
  AuditEntry,
  ActivityAuditPayload,
  HistoryEntity,
  HistoryItem,
} from '../audit/audit.types';
import { hasPermission } from '../common/authorization/has-permission';
import { DEFAULT_TX_OPTIONS, type ReassignEntity } from '../common/constants';
import {
  hasCode,
  isDeadlock,
  isForeignKeyViolation,
} from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import {
  PermissionModule,
  Prisma,
  type ActivityType,
} from '../generated/prisma/client';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  homeOf,
  ownWhere,
  timelineWhere,
  type TimelineScopes,
} from '../common/authorization/record-links';
import {
  activityActions,
  mayDelete,
  visibleWhere,
  type ActivityHome,
} from './activity-access';
import {
  checkActivityEdit,
  checkNewActivity,
  hasSubject,
  type RuleFailure,
} from './activity-rules';
import type {
  Timeline,
  TimelineActivity,
  TimelineItem,
} from './activities.types';
import type {
  CreateActivityDto,
  TimelineQueryDto,
  UpdateActivityDto,
} from './dto/activity-fields.dto';
import {
  afterCursor,
  mergePage,
  parseCursor,
  type CursorBound,
  type TimelineKey,
} from '../common/timeline-page';

const MSG_ENTRY_NOT_FOUND = 'This entry was not found';
const MSG_BAD_CURSOR = 'This list changed. Reload and try again';
const MSG_CHANGED =
  'This entry was just changed by someone else. Reload and try again';
const MSG_LOAD_FAILED = 'Failed to load activity';
const MSG_SAVE_FAILED = 'Failed to save entry';

const ACTIVITIES_MODULE = PermissionModule.ACTIVITIES;

const ACTIVITY_SELECT = {
  id: true,
  type: true,
  subject: true,
  body: true,
  occurredAt: true,
  editedAt: true,
  authorId: true,
  leadId: true,
  accountId: true,
  contactId: true,
  dealId: true,
  author: { select: PERSON_REF_SELECT },
  lead: { select: { name: true, archivedAt: true, status: true } },
  account: { select: { archivedAt: true } },
  contact: {
    select: { firstName: true, lastName: true, archivedAt: true },
  },
  deal: { select: { title: true, archivedAt: true } },
} satisfies Prisma.ActivitySelect;

type ActivityRow = Prisma.ActivityGetPayload<{
  select: typeof ACTIVITY_SELECT;
}>;

type OwnRow = {
  id: string;
  type: ActivityRow['type'];
  subject: string | null;
  body: string | null;
  occurredAt: Date;
  authorId: string;
};

const OWN_SELECT = {
  id: true,
  type: true,
  subject: true,
  body: true,
  occurredAt: true,
  authorId: true,
} satisfies Prisma.ActivitySelect;

/** What a new entry carries; `date` and `time` are company time and absent for a note. */
export type NewActivityEntry = {
  type: ActivityType;
  subject?: string | null;
  body: string;
  date?: string;
  time?: string;
};

type Raw =
  | (TimelineKey & { source: 'A'; row: ActivityRow })
  | (TimelineKey & { source: 'H'; item: HistoryItem | null });

function fullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

function historyEntityOf(entity: ReassignEntity): HistoryEntity {
  switch (entity) {
    case 'LEADS':
      return 'LEAD';
    case 'ACCOUNTS':
      return 'ACCOUNT';
    case 'CONTACTS':
      return 'CONTACT';
    case 'DEALS':
      return 'DEAL';
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** The link column an activity of this home carries. One link, never more. */
function linkData(
  home: ActivityHome,
): Pick<
  Prisma.ActivityUncheckedCreateInput,
  'leadId' | 'accountId' | 'contactId' | 'dealId'
> {
  switch (home.entity) {
    case 'LEADS':
      return { leadId: home.id };
    case 'ACCOUNTS':
      return { accountId: home.id };
    case 'CONTACTS':
      return { contactId: home.id };
    case 'DEALS':
      return { dealId: home.id };
    default: {
      const unreachable: never = home.entity;
      return unreachable;
    }
  }
}

/** Ids and the type only: never the text or the subject. */
function editedEntry(
  entity: ReassignEntity,
  entityId: string,
  after: ActivityAuditPayload,
): AuditEntry {
  switch (entity) {
    case 'LEADS':
      return { action: 'lead.activity_edited', entityId, after };
    case 'ACCOUNTS':
      return { action: 'account.activity_edited', entityId, after };
    case 'CONTACTS':
      return { action: 'contact.activity_edited', entityId, after };
    case 'DEALS':
      return { action: 'deal.activity_edited', entityId, after };
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

function deletedEntry(
  entity: ReassignEntity,
  entityId: string,
  before: ActivityAuditPayload,
): AuditEntry {
  switch (entity) {
    case 'LEADS':
      return { action: 'lead.activity_deleted', entityId, before };
    case 'ACCOUNTS':
      return { action: 'account.activity_deleted', entityId, before };
    case 'CONTACTS':
      return { action: 'contact.activity_deleted', entityId, before };
    case 'DEALS':
      return { action: 'deal.activity_deleted', entityId, before };
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

function ruleError(failure: RuleFailure): HttpException {
  return fieldError(failure.field, failure.message);
}

/**
 * Activities on leads, companies, contacts and deals (plan 14). Each record is
 * reached only through its module (`RecordAccess` and `viewWhere`); this
 * service reads and writes the Activity table and nothing else. Text and
 * subjects never go into an audit row or a log.
 */
@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(LeadsService) private readonly leads: LeadsService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(DealsService) private readonly deals: DealsService,
    private readonly sources: LeadSourcesService,
  ) {}

  // --- conversion (called by ConversionService inside its transaction) --------

  /**
   * The lead's activities get the new company and contact as extra links. They
   * stay homed on the lead, and the links never grant visibility (5.1).
   */
  async linkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId },
      data: { accountId, contactId },
    });
  }

  /**
   * Undo of a conversion: clears only the links the conversion set. Entries
   * are never deleted. `leadId` stays, so the one-home check still holds.
   */
  async unlinkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId, accountId },
      data: { accountId: null },
    });
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId, contactId },
      data: { contactId: null },
    });
  }

  // --- reads -------------------------------------------------------------------

  async timeline(
    user: AuthUser,
    entity: ReassignEntity,
    recordId: string,
    query: TimelineQueryDto,
  ): Promise<Timeline> {
    // Compared with stored ids below, which are lower case.
    const id = recordId.toLowerCase();
    try {
      await this.access(entity).assertCanView(user, id);
      const cursor =
        query.cursor === undefined ? null : parseCursor(query.cursor);
      if (query.cursor !== undefined && cursor === null) {
        throw new BadRequestException(MSG_BAD_CURSOR);
      }
      const take = query.limit + 1;
      const readActivities = hasPermission(user, ACTIVITIES_MODULE, 'view');
      const readChanges = query.show === 'ALL';
      const scopes = this.scopes(user);

      const [activityRows, changeRows] = await Promise.all([
        readActivities
          ? this.prisma.activity.findMany({
              where: {
                AND: [
                  { companyId: user.companyId },
                  timelineWhere(entity, id, scopes),
                  this.activityBound(afterCursor('A', cursor)),
                ],
              },
              orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
              take,
              select: ACTIVITY_SELECT,
            })
          : Promise.resolve([]),
        readChanges
          ? this.audit.historySlice(
              user,
              historyEntityOf(entity),
              id,
              cursor,
              take,
              this.resolvers(user, entity),
            )
          : Promise.resolve([]),
      ]);

      const raw: Raw[] = [
        ...activityRows.map((row): Raw => ({
          source: 'A',
          at: row.occurredAt,
          id: row.id,
          row,
        })),
        ...changeRows.map((row): Raw => ({
          source: 'H',
          at: row.at,
          id: row.id,
          item: row.item,
        })),
      ];
      const { page, next } = mergePage(raw, query.limit);
      const items: TimelineItem[] = [];
      for (const entry of page) {
        if (entry.source === 'A') {
          items.push(this.toActivity(user, entry.row, { entity, id }));
        } else if (entry.item !== null) {
          items.push({ kind: 'CHANGE', ...entry.item });
        }
      }
      return { items, nextCursor: next };
    } catch (error) {
      throw this.fail('timeline', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ------------------------------------------------------------------

  async add(user: AuthUser, dto: CreateActivityDto): Promise<{ id: string }> {
    try {
      const home: ActivityHome = { entity: dto.entity, id: dto.recordId };
      const created = await this.write((tx) =>
        this.addWithin(tx, user, home, dto),
      );
      this.logger.log(
        `[activities:add] actor=${user.id} entity=${home.entity} record=${home.id} activity=${created} type=${dto.type}`,
      );
      return { id: created };
    } catch (error) {
      throw this.fail('add', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * One entry inside the caller's transaction (a finished follow-up logs
   * through this). Needs ACTIVITIES.create and edit on the home record, which
   * is locked here. Returns the new id.
   */
  async addWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    home: ActivityHome,
    entry: NewActivityEntry,
  ): Promise<string> {
    if (!hasPermission(user, ACTIVITIES_MODULE, 'create')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    await this.access(home.entity).lockForChange(tx, user, home.id);
    const checked = checkNewActivity(
      {
        type: entry.type,
        subject: entry.subject,
        date: entry.date,
        time: entry.time,
      },
      user.company.timezone,
      new Date(),
    );
    if ('failure' in checked) throw ruleError(checked.failure);
    const row = await tx.activity.create({
      data: {
        companyId: user.companyId,
        type: entry.type,
        subject: hasSubject(entry.type) ? (entry.subject ?? null) : null,
        body: entry.body,
        occurredAt: checked.at,
        authorId: user.id,
        ...linkData(home),
      },
      select: { id: true },
    });
    return row.id;
  }

  async edit(
    user: AuthUser,
    activityId: string,
    dto: UpdateActivityDto,
  ): Promise<{ id: string }> {
    try {
      const result = await this.write(async (tx) => {
        const { home, existing } = await this.lockHomeAndRead(
          tx,
          user,
          activityId,
        );
        if (existing.authorId !== user.id) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        const checked = checkActivityEdit(
          existing.type,
          { subject: dto.subject, date: dto.date, time: dto.time },
          user.company.timezone,
          new Date(),
        );
        if ('failure' in checked) throw ruleError(checked.failure);

        const data: Prisma.ActivityUncheckedUpdateManyInput = {};
        if (dto.body !== undefined && dto.body !== existing.body) {
          data.body = dto.body;
        }
        if (
          dto.subject !== undefined &&
          hasSubject(existing.type) &&
          dto.subject !== existing.subject
        ) {
          data.subject = dto.subject;
        }
        if (
          checked.at !== null &&
          checked.at.getTime() !== existing.occurredAt.getTime()
        ) {
          data.occurredAt = checked.at;
        }
        // An edit that changes nothing writes nothing.
        if (Object.keys(data).length === 0) return { changed: false, home };

        data.editedAt = new Date();
        const written = await tx.activity.updateMany({
          where: {
            id: activityId,
            companyId: user.companyId,
            ...ownWhere(home.entity, home.id),
          },
          data,
        });
        if (written.count === 0) {
          throw new NotFoundException(MSG_ENTRY_NOT_FOUND);
        }
        await this.audit.record(tx, user, [
          editedEntry(home.entity, home.id, {
            activityId,
            authorId: existing.authorId,
            type: existing.type,
          }),
        ]);
        return { changed: true, home };
      });
      if (result.changed) {
        this.logger.log(
          `[activities:edit] actor=${user.id} entity=${result.home.entity} record=${result.home.id} activity=${activityId}`,
        );
      }
      return { id: activityId };
    } catch (error) {
      throw this.fail('edit', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, activityId: string): Promise<{ id: string }> {
    try {
      const home = await this.write(async (tx) => {
        const found = await this.lockHomeAndRead(tx, user, activityId);
        if (!mayDelete(user, found.home.entity, found.existing.authorId)) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        const removed = await tx.activity.deleteMany({
          where: {
            id: activityId,
            companyId: user.companyId,
            ...ownWhere(found.home.entity, found.home.id),
          },
        });
        if (removed.count === 0) {
          throw new NotFoundException(MSG_ENTRY_NOT_FOUND);
        }
        await this.audit.record(tx, user, [
          deletedEntry(found.home.entity, found.home.id, {
            activityId,
            authorId: found.existing.authorId,
            type: found.existing.type,
          }),
        ]);
        return found.home;
      });
      this.logger.log(
        `[activities:delete] actor=${user.id} entity=${home.entity} record=${home.id} activity=${activityId}`,
      );
      return { id: activityId };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -----------------------------------------------------------------

  /**
   * Steps 1 to 3 of an edit or delete (5.5): find the entry among those the
   * reader may see, lock its home, read it again under the lock. One 404 for
   * missing, other tenant and not visible.
   */
  private async lockHomeAndRead(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    activityId: string,
  ): Promise<{ home: ActivityHome; existing: OwnRow }> {
    if (!hasPermission(user, ACTIVITIES_MODULE, 'view')) {
      throw new NotFoundException(MSG_ENTRY_NOT_FOUND);
    }
    const first = await tx.activity.findFirst({
      where: {
        AND: [
          { id: activityId, companyId: user.companyId },
          visibleWhere(this.scopes(user)),
        ],
      },
      select: {
        leadId: true,
        accountId: true,
        contactId: true,
        dealId: true,
      },
    });
    const home = first === null ? null : homeOf(first);
    if (home === null) throw new NotFoundException(MSG_ENTRY_NOT_FOUND);

    await this.access(home.entity).lockForChange(tx, user, home.id);

    const existing = await tx.activity.findFirst({
      where: {
        id: activityId,
        companyId: user.companyId,
        ...ownWhere(home.entity, home.id),
      },
      select: OWN_SELECT,
    });
    if (existing === null) throw new NotFoundException(MSG_ENTRY_NOT_FOUND);
    return { home, existing };
  }

  private access(entity: ReassignEntity): RecordAccess {
    switch (entity) {
      case 'LEADS':
        return this.leads;
      case 'ACCOUNTS':
        return this.accounts;
      case 'CONTACTS':
        return this.contacts;
      case 'DEALS':
        return this.deals;
      default: {
        const unreachable: never = entity;
        return unreachable;
      }
    }
  }

  private scopes(user: AuthUser): TimelineScopes {
    return {
      leads: this.leads.viewWhere(user),
      accounts: this.accounts.viewWhere(user),
      contacts: this.contacts.viewWhere(user),
      deals: this.deals.viewWhere(user),
    };
  }

  /** Names in changes resolve only through the reader's own scope. */
  private resolvers(user: AuthUser, entity: ReassignEntity): HistoryResolvers {
    const accounts = (ids: string[]): Promise<Map<string, string>> =>
      this.accounts.resolveHistoryNames(user, ids);
    switch (entity) {
      case 'LEADS':
        return {
          // Lead changes carry no company ids.
          accounts: () => Promise.resolve(new Map<string, string>()),
          sources: (ids) => this.sources.namesByIds(user, ids),
        };
      case 'ACCOUNTS':
      case 'CONTACTS':
        return { accounts };
      case 'DEALS':
        return {
          accounts,
          contacts: (ids) => this.contacts.resolveHistoryNames(user, ids),
        };
      default: {
        const unreachable: never = entity;
        return unreachable;
      }
    }
  }

  private activityBound(bound: CursorBound | null): Prisma.ActivityWhereInput {
    if (bound === null) return {};
    switch (bound.mode) {
      case 'before':
        return { occurredAt: { lt: bound.at } };
      case 'upTo':
        return { occurredAt: { lte: bound.at } };
      case 'afterId':
        return {
          OR: [
            { occurredAt: { lt: bound.at } },
            { occurredAt: bound.at, id: { gt: bound.id } },
          ],
        };
      default: {
        const unreachable: never = bound;
        return unreachable;
      }
    }
  }

  /**
   * One entry as the reader sees it. The home is proved visible by the query
   * that returned the row, so its name may be shown. Actions follow the home.
   */
  private toActivity(
    user: AuthUser,
    row: ActivityRow,
    viewed: ActivityHome,
  ): TimelineActivity {
    const home = homeOf(row);
    let origin: TimelineActivity['origin'] = null;
    let readOnly = true;
    if (home !== null) {
      let name = '';
      switch (home.entity) {
        case 'LEADS':
          name = row.lead?.name ?? '';
          readOnly =
            row.lead === null ||
            row.lead.archivedAt !== null ||
            row.lead.status === 'CONVERTED';
          break;
        case 'ACCOUNTS':
          readOnly = row.account === null || row.account.archivedAt !== null;
          break;
        case 'CONTACTS':
          name = row.contact
            ? fullName(row.contact.firstName, row.contact.lastName)
            : '';
          readOnly = row.contact === null || row.contact.archivedAt !== null;
          break;
        case 'DEALS':
          name = row.deal?.title ?? '';
          readOnly = row.deal === null || row.deal.archivedAt !== null;
          break;
        default: {
          const unreachable: never = home.entity;
          return unreachable;
        }
      }
      if (home.entity !== viewed.entity || home.id !== viewed.id) {
        origin = { entity: home.entity, id: home.id, name };
      }
    }
    return {
      kind: 'ACTIVITY',
      id: row.id,
      type: row.type,
      at: row.occurredAt.toISOString(),
      subject: row.subject,
      body: row.body ?? '',
      author: row.author,
      editedAt: row.editedAt?.toISOString() ?? null,
      origin,
      actions:
        home === null
          ? { edit: false, delete: false }
          : activityActions(user, home.entity, row.authorId, readOnly),
    };
  }

  /** One transaction; once more after a deadlock. */
  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (
      hasCode(error, 'P2003') ||
      isForeignKeyViolation(error) ||
      isDeadlock(error)
    ) {
      return new ConflictException(MSG_CHANGED);
    }
    this.logger.error(`[activities:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
