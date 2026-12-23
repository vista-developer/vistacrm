import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { ReminderRuleValues } from '../audit/audit.types';
import { hasPermission } from '../common/authorization/has-permission';
import {
  DEFAULT_TX_OPTIONS,
  REMINDER_RULES_PER_SUBJECT_MAX,
} from '../common/constants';
import {
  hasCode,
  isDeadlock,
  isForeignKeyViolation,
  lockCompany,
  p2002Targets,
} from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import {
  PermissionModule,
  Prisma,
  type ReminderSubject,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateReminderRuleDto,
  ListReminderRulesDto,
  UpdateReminderRuleDto,
  VersionDto,
} from './dto/reminder-rule-fields.dto';
import {
  assertRuleFields,
  isClientSchedule,
  clientSecondMessage,
  isSameReminder,
  MSG_SUBJECT_UNAVAILABLE,
  subjectFactsOf,
  supportsOf,
  MSG_SERVICE_UNKNOWN,
  orderedChannels,
  orderedRoles,
  type RuleFields,
} from './reminder-rule-checks';
import { ReminderRegistry } from './reminder.registry';
import type { ReminderResolver, ReminderSubjectFacts } from './reminder.types';
import type { ReminderRuleItem } from './reminders.types';

export const MSG_RULE_NOT_FOUND = 'Reminder not found';
export const MSG_RULE_CHANGED =
  'This reminder was just changed. Reload and try again';
export const MSG_RULE_LIMIT = `A subject can have up to ${REMINDER_RULES_PER_SUBJECT_MAX} reminders`;
export const MSG_RULE_DUPLICATE = 'The same reminder already exists';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_LOAD_FAILED = 'Failed to load reminders';
const MSG_SAVE_FAILED = 'Failed to save reminder';

const SELECT = {
  id: true,
  subject: true,
  timing: true,
  offsetDays: true,
  sendTime: true,
  minutesBefore: true,
  offsetDaysList: true,
  channels: true,
  recipientRoles: true,
  grouped: true,
  isActive: true,
  serviceIds: true,
  version: true,
  createdById: true,
  updatedAt: true,
} satisfies Prisma.ReminderRuleSelect;

type Row = Prisma.ReminderRuleGetPayload<{ select: typeof SELECT }>;
type RuleDb = Pick<Prisma.TransactionClient, 'reminderRule'>;

const AUDITED_FIELDS = [
  'timing',
  'offsetDays',
  'sendTime',
  'minutesBefore',
  'offsetDaysList',
  'channels',
  'recipientRoles',
  'grouped',
  'isActive',
  'serviceIds',
] as const;
type AuditedField = (typeof AUDITED_FIELDS)[number];

function sortedDays(days: readonly number[]): number[] {
  return [...days].sort((a, b) => a - b);
}

function sortedIds(ids: readonly string[]): string[] {
  return [...ids].sort();
}

function fieldsOf(row: Row): RuleFields {
  return {
    timing: row.timing,
    offsetDays: row.offsetDays,
    sendTime: row.sendTime,
    minutesBefore: row.minutesBefore,
    offsetDaysList: sortedDays(row.offsetDaysList),
    channels: orderedChannels(row.channels),
    recipientRoles: orderedRoles(row.recipientRoles),
    grouped: row.grouped,
    isActive: row.isActive,
    serviceIds: sortedIds(row.serviceIds),
  };
}

function valuesOf(row: Row): ReminderRuleValues {
  return { subject: row.subject, ...fieldsOf(row) };
}

function sameValue(a: unknown, b: unknown): boolean {
  return Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((value, i) => value === b[i])
    : a === b;
}

/** Sort key: subject, BEFORE_TIME first, then day, time, minutes, id. */
function compareRules(a: Row, b: Row): number {
  const text = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);
  const num = (x: number | null, y: number | null): number =>
    (x ?? Number.MAX_SAFE_INTEGER) - (y ?? Number.MAX_SAFE_INTEGER);
  const rank = (row: Row): number => (row.timing === 'BEFORE_TIME' ? 0 : 1);
  return (
    text(a.subject, b.subject) ||
    rank(a) - rank(b) ||
    num(a.offsetDays, b.offsetDays) ||
    num(a.offsetDaysList[0] ?? null, b.offsetDaysList[0] ?? null) ||
    text(a.sendTime ?? '', b.sendTime ?? '') ||
    num(a.minutesBefore, b.minutesBefore) ||
    text(a.id, b.id)
  );
}

/**
 * Reminder rules (plan 17, 5.3 "Rule writes"). Every write is one transaction,
 * with one retry on deadlock, and writes its audit row inside. A change
 * raises `version` and removes the rule's pending events nobody has taken; the
 * planner then plans the rule again from the current subjects. Only
 * REMINDERS.configure writes. Nothing here reads a subject's tables.
 */
@Injectable()
export class ReminderRulesService {
  private readonly logger = new Logger(ReminderRulesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly registry: ReminderRegistry,
  ) {}

  async list(
    user: AuthUser,
    query: ListReminderRulesDto,
  ): Promise<Paginated<ReminderRuleItem>> {
    try {
      const rows = await this.prisma.reminderRule.findMany({
        where: {
          companyId: user.companyId,
          ...(query.subject === undefined ? {} : { subject: query.subject }),
        },
        select: SELECT,
      });
      rows.sort(compareRules);
      const start = (query.page - 1) * query.limit;
      return {
        items: rows
          .slice(start, start + query.limit)
          .map((row) => this.toItem(user, row)),
        total: rows.length,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /** What each subject's dialog may offer (plan 23, 4.1). Nothing company-specific. */
  subjects(): ReminderSubjectFacts[] {
    return this.registry
      .all()
      .map((resolver) => subjectFactsOf(resolver))
      .sort((a, b) =>
        a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0,
      );
  }

  async create(
    user: AuthUser,
    dto: CreateReminderRuleDto,
  ): Promise<ReminderRuleItem> {
    const resolver = this.registry.find(dto.subject);
    if (resolver === null) {
      throw fieldError('subject', MSG_SUBJECT_UNAVAILABLE);
    }
    const fields: RuleFields = {
      timing: dto.timing,
      offsetDays: dto.offsetDays ?? null,
      sendTime: dto.sendTime ?? null,
      minutesBefore: dto.minutesBefore ?? null,
      offsetDaysList: sortedDays(dto.offsetDaysList ?? []),
      channels: orderedChannels(dto.channels),
      recipientRoles: orderedRoles(dto.recipientRoles),
      grouped: dto.grouped,
      isActive: dto.isActive,
      serviceIds: sortedIds(dto.serviceIds ?? []),
    };
    assertRuleFields(fields, dto, supportsOf(resolver));
    try {
      await this.assertKnownServices(
        resolver,
        user.companyId,
        fields.serviceIds ?? [],
      );
      const row = await this.write(user, async (tx) => {
        await lockCompany(tx, `${user.companyId}:reminder-rules`);
        const same = await tx.reminderRule.findMany({
          where: { companyId: user.companyId, subject: dto.subject },
          select: SELECT,
        });
        if (same.length >= REMINDER_RULES_PER_SUBJECT_MAX) {
          throw new ConflictException(MSG_RULE_LIMIT);
        }
        if (same.some((other) => isSameReminder(fieldsOf(other), fields))) {
          throw new ConflictException(MSG_RULE_DUPLICATE);
        }
        // One client schedule per company (the unique index is the backstop).
        if (
          isClientSchedule(fields) &&
          same.some((other) => isClientSchedule(other))
        ) {
          throw new ConflictException(clientSecondMessage(dto.subject));
        }
        const created = await tx.reminderRule.create({
          data: {
            companyId: user.companyId,
            subject: dto.subject,
            ...fields,
            createdById: user.id,
          },
          select: SELECT,
        });
        await this.audit.record(tx, user, [
          {
            action: 'reminderrule.created',
            entityId: created.id,
            after: valuesOf(created),
          },
        ]);
        return created;
      });
      this.logger.log(`[reminders:createRule] actor=${user.id} rule=${row.id}`);
      return this.toItem(user, row);
    } catch (error) {
      throw this.fail('createRule', error, MSG_SAVE_FAILED, dto.subject);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateReminderRuleDto,
  ): Promise<ReminderRuleItem> {
    const sent = [
      dto.timing,
      dto.offsetDays,
      dto.sendTime,
      dto.minutesBefore,
      dto.offsetDaysList,
      dto.channels,
      dto.recipientRoles,
      dto.grouped,
      dto.isActive,
      dto.serviceIds,
    ];
    if (sent.every((value) => value === undefined)) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    let subject: ReminderSubject | undefined;
    try {
      // Checked before the transaction: the catalog read uses its own connection, and a rule's
      // subject never changes. A rule that is not found is refused inside, as before.
      if (dto.serviceIds !== undefined && dto.serviceIds.length > 0) {
        const found = await this.prisma.reminderRule.findFirst({
          where: { id, companyId: user.companyId },
          select: { subject: true },
        });
        const known = found === null ? null : this.registry.find(found.subject);
        // A subject without a service filter is refused by the field checks inside.
        if (known !== null && known.knownServiceIds !== undefined) {
          await this.assertKnownServices(
            known,
            user.companyId,
            sortedIds(dto.serviceIds),
          );
        }
      }
      const result = await this.write(user, async (tx) => {
        await lockCompany(tx, `${user.companyId}:reminder-rules`);
        const existing = await this.lockRule(tx, user, id, 'edit');
        subject = existing.subject;
        if (existing.version !== dto.version) {
          throw new ConflictException(MSG_RULE_CHANGED);
        }
        const resolver = this.registry.find(existing.subject);
        if (resolver === null) {
          throw fieldError('subject', MSG_SUBJECT_UNAVAILABLE);
        }
        const stored = fieldsOf(existing);
        const timing = dto.timing ?? stored.timing;
        const switched = timing !== stored.timing;
        const keepsDay =
          !switched ||
          (timing !== 'BEFORE_TIME' &&
            timing !== 'DAYS_AT_TIME' &&
            stored.timing !== 'BEFORE_TIME' &&
            stored.timing !== 'DAYS_AT_TIME');
        const keepsTime =
          !switched ||
          (timing !== 'BEFORE_TIME' && stored.timing !== 'BEFORE_TIME');
        const merged: RuleFields = {
          timing,
          offsetDays: dto.offsetDays ?? (keepsDay ? stored.offsetDays : null),
          sendTime: dto.sendTime ?? (keepsTime ? stored.sendTime : null),
          minutesBefore:
            dto.minutesBefore ?? (switched ? null : stored.minutesBefore),
          offsetDaysList: sortedDays(
            dto.offsetDaysList ?? (switched ? [] : stored.offsetDaysList),
          ),
          channels: orderedChannels(dto.channels ?? stored.channels),
          recipientRoles: orderedRoles(
            dto.recipientRoles ?? stored.recipientRoles,
          ),
          // A rule that moves to "before its time" can no longer be grouped.
          grouped:
            dto.grouped ?? (timing === 'BEFORE_TIME' ? false : stored.grouped),
          isActive: dto.isActive ?? stored.isActive,
          serviceIds: sortedIds(dto.serviceIds ?? stored.serviceIds ?? []),
        };
        assertRuleFields(merged, dto, supportsOf(resolver));

        const before: Partial<ReminderRuleValues> = {};
        const after: Partial<ReminderRuleValues> = {};
        for (const field of AUDITED_FIELDS) {
          if (sameValue(stored[field], merged[field])) continue;
          this.copyField(before, stored, field);
          this.copyField(after, merged, field);
        }
        if (Object.keys(after).length === 0) {
          return { row: existing, changed: false };
        }

        const others = await tx.reminderRule.findMany({
          where: {
            companyId: user.companyId,
            subject: existing.subject,
            id: { not: id },
          },
          select: SELECT,
        });
        if (others.some((other) => isSameReminder(fieldsOf(other), merged))) {
          throw new ConflictException(MSG_RULE_DUPLICATE);
        }
        if (
          isClientSchedule(merged) &&
          others.some((other) => isClientSchedule(other))
        ) {
          throw new ConflictException(clientSecondMessage(existing.subject));
        }

        const row = await tx.reminderRule.update({
          where: { id: existing.id },
          data: { ...merged, version: { increment: 1 } },
          select: SELECT,
        });
        await this.dropUntakenEvents(tx, existing.id);
        await this.audit.record(tx, user, [
          { action: 'reminderrule.updated', entityId: id, before, after },
        ]);
        return { row, changed: true };
      });
      if (result.changed) {
        this.logger.log(`[reminders:updateRule] actor=${user.id} rule=${id}`);
      }
      return this.toItem(user, result.row);
    } catch (error) {
      throw this.fail('updateRule', error, MSG_SAVE_FAILED, subject);
    }
  }

  async remove(
    user: AuthUser,
    id: string,
    dto: VersionDto,
  ): Promise<{ id: string }> {
    try {
      await this.write(user, async (tx) => {
        const existing = await this.lockRule(tx, user, id, 'delete');
        if (existing.version !== dto.version) {
          throw new ConflictException(MSG_RULE_CHANGED);
        }
        await this.dropUntakenEvents(tx, existing.id);
        // Events already taken or finished keep their history with no rule.
        await tx.reminderRule.delete({ where: { id: existing.id } });
        await this.audit.record(tx, user, [
          {
            action: 'reminderrule.deleted',
            entityId: existing.id,
            before: valuesOf(existing),
          },
        ]);
      });
      this.logger.log(`[reminders:deleteRule] actor=${user.id} rule=${id}`);
      return { id };
    } catch (error) {
      throw this.fail('deleteRule', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /** 400 on `serviceIds` when the subject's module does not know one of the ids for this company. */
  private async assertKnownServices(
    resolver: ReminderResolver,
    companyId: string,
    ids: readonly string[],
  ): Promise<void> {
    if (ids.length === 0) return;
    if (resolver.knownServiceIds === undefined) {
      throw fieldError('serviceIds', MSG_SERVICE_UNKNOWN);
    }
    const known = await resolver.knownServiceIds(companyId, ids);
    if (ids.some((id) => !known.includes(id))) {
      throw fieldError('serviceIds', MSG_SERVICE_UNKNOWN);
    }
  }

  private copyField(
    target: Partial<ReminderRuleValues>,
    source: RuleFields,
    field: AuditedField,
  ): void {
    switch (field) {
      case 'timing':
        target.timing = source.timing;
        break;
      case 'offsetDays':
        target.offsetDays = source.offsetDays;
        break;
      case 'sendTime':
        target.sendTime = source.sendTime;
        break;
      case 'minutesBefore':
        target.minutesBefore = source.minutesBefore;
        break;
      case 'offsetDaysList':
        target.offsetDaysList = [...source.offsetDaysList];
        break;
      case 'channels':
        target.channels = [...source.channels];
        break;
      case 'recipientRoles':
        target.recipientRoles = [...source.recipientRoles];
        break;
      case 'grouped':
        target.grouped = source.grouped;
        break;
      case 'isActive':
        target.isActive = source.isActive;
        break;
      case 'serviceIds':
        target.serviceIds = [...(source.serviceIds ?? [])];
        break;
      default: {
        const unreachable: never = field;
        return unreachable;
      }
    }
  }

  /** Locks the rule row (company-scoped); 404 when it is missing or another company's. */
  private async lockRule(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    purpose: 'edit' | 'delete',
  ): Promise<Row> {
    // An edit keeps the key: the planner's event inserts (FOR KEY SHARE on the
    // rule) then need not wait for it.
    const locked =
      purpose === 'edit'
        ? await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "ReminderRule"
            WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
            FOR NO KEY UPDATE`
        : await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "ReminderRule"
            WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
            FOR UPDATE`;
    if (locked.length === 0) throw new NotFoundException(MSG_RULE_NOT_FOUND);
    const row = await (tx as RuleDb).reminderRule.findFirst({
      where: { id, companyId: user.companyId },
      select: SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_RULE_NOT_FOUND);
    return row;
  }

  /** Pending events nobody has taken; sent, skipped, failed and taken ones stay. */
  private async dropUntakenEvents(
    tx: Prisma.TransactionClient,
    ruleId: string,
  ): Promise<void> {
    await tx.reminderEvent.deleteMany({
      where: { ruleId, status: 'PENDING', attempts: 0 },
    });
  }

  /** One transaction; one retry on deadlock. */
  private async write<T>(
    user: AuthUser,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const run = (): Promise<T> =>
      this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      this.logger.warn(
        `[reminders:write] deadlock, retrying company=${user.companyId}`,
      );
      return await run();
    }
  }

  private toItem(user: AuthUser, row: Row): ReminderRuleItem {
    const configure = hasPermission(
      user,
      PermissionModule.REMINDERS,
      'configure',
    );
    return {
      id: row.id,
      subject: row.subject,
      timing: row.timing,
      offsetDays: row.offsetDays,
      sendTime: row.sendTime,
      minutesBefore: row.minutesBefore,
      offsetDaysList: sortedDays(row.offsetDaysList),
      channels: orderedChannels(row.channels),
      recipientRoles: orderedRoles(row.recipientRoles),
      grouped: row.grouped,
      isActive: row.isActive,
      serviceIds: sortedIds(row.serviceIds),
      isClientSchedule: isClientSchedule(row),
      isDefault: row.createdById === null,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
      actions: { edit: configure, delete: configure },
    };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
    subject?: ReminderSubject,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      // The only unique index a rule can trip is the one client schedule.
      this.logger.warn(
        `[reminders:${method}] conflict ${p2002Targets(error).join(',')}`,
      );
      return new ConflictException(
        clientSecondMessage(subject ?? 'PAYMENT_DUE'),
      );
    }
    if (isForeignKeyViolation(error) || isDeadlock(error)) {
      this.logger.warn(`[reminders:${method}] conflict`);
      return new ConflictException(MSG_RULE_CHANGED);
    }
    this.logger.error(`[reminders:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
