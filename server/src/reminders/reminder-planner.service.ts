import { Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_TX_OPTIONS,
  REMINDER_FEED_OVERLAP_MS,
  REMINDER_FULL_PASS_MS,
  REMINDER_FEED_PAGE,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import type { Prisma, ReminderSubject } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_FOLLOW_UP_PLAN } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import {
  desiredEvents,
  diffEvents,
  subjectLink,
  subjectWhere,
} from './reminder-plan';
import { ReminderRegistry } from './reminder.registry';
import type { ReminderResolver, RoleKind, RuleSpec } from './reminder.types';

const RULE_PASS_LIMIT = 50;
/** A subject that keeps failing is given up on after this many runs. */
const SUBJECT_RETRY_MAX = 5;

export type PlanResult = { inserted: number; deleted: number };

export type PlanOptions = {
  /** Plan only this rule (a rule changed). */
  ruleId?: string;
  now?: Date;
  /** Days off per company, shared by one run. */
  daysOff?: Map<string, readonly number[]>;
};

export type PlanSummary = { planned: number; failed: number };

const RULE_SELECT = {
  id: true,
  version: true,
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
} satisfies Prisma.ReminderRuleSelect;

/**
 * Writes the events a subject should have (plan 17, 5.3). One short
 * transaction per subject under an advisory lock, so two planners never
 * interleave. It never reads a subject's tables (the resolver does) and never
 * locks them, so it neither waits on nor blocks a write to a subject. Planning
 * twice gives nothing new.
 */
@Injectable()
export class ReminderPlannerService {
  private readonly logger = new Logger(ReminderPlannerService.name);
  /** Start of the last full successful pass, per subject. Empty after a restart. */
  private readonly watermarks = new Map<ReminderSubject, Date>();
  /** When every open subject was last planned, per subject. */
  private readonly fullPasses = new Map<ReminderSubject, Date>();
  private stopped = false;
  /** Subjects whose planning failed, tried again next run. */
  private readonly retries = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ReminderRegistry,
    private readonly settings: SettingsService,
  ) {}

  /** The server is shutting down: long passes end early and are not marked done. */
  stop(): void {
    this.stopped = true;
  }

  /** One run's planning: the change feed, then the rules that changed. */
  async planPending(now: Date = new Date()): Promise<PlanSummary> {
    const summary: PlanSummary = { planned: 0, failed: 0 };
    const daysOff = new Map<string, readonly number[]>();
    for (const resolver of this.registry.all()) {
      await this.feed(resolver, { now, daysOff }, summary);
    }
    await this.replanRules({ now, daysOff }, summary);
    return summary;
  }

  /**
   * Makes the stored events of one subject match its rules. Safe to run
   * twice. Events nobody has taken that no longer fit are removed, missing
   * ones are inserted, everything else stays.
   */
  async planSubject(
    subject: ReminderSubject,
    id: string,
    options: PlanOptions = {},
  ): Promise<PlanResult> {
    const resolver = this.registry.find(subject);
    if (resolver === null) return { inserted: 0, deleted: 0 };
    const run = (): Promise<PlanResult> =>
      this.prisma.$transaction(
        (tx) => this.planWithin(tx, resolver, id, options),
        DEFAULT_TX_OPTIONS,
      );
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  private async planWithin(
    tx: Prisma.TransactionClient,
    resolver: ReminderResolver,
    id: string,
    options: PlanOptions,
  ): Promise<PlanResult> {
    const { subject } = resolver;
    const lockKey = `reminders:${subject}:${id}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;
    // Read after the lock, so the newest committed state is what gets planned.
    const facts = await resolver.planFacts(id);
    const rules: RuleSpec[] =
      facts === null
        ? []
        : await tx.reminderRule.findMany({
            where: {
              companyId: facts.companyId,
              subject,
              isActive: true,
              ...(options.ruleId === undefined ? {} : { id: options.ruleId }),
            },
            select: RULE_SELECT,
          });
    const daysOff =
      facts === null || rules.length === 0
        ? []
        : await this.daysOffOf(facts.companyId, options.daysOff);
    const desired = desiredEvents({
      subject,
      subjectId: id,
      facts,
      rules,
      daysOff,
      now: options.now ?? new Date(),
      ...(resolver.dayRange === undefined
        ? {}
        : { dayRange: (kind: RoleKind) => resolver.dayRange?.(kind) ?? null }),
      ...(resolver.groupFamily === undefined
        ? {}
        : { groupFamily: resolver.groupFamily }),
    });
    const stored = await tx.reminderEvent.findMany({
      where: {
        ...subjectWhere(subject, id),
        ...(options.ruleId === undefined ? {} : { ruleId: options.ruleId }),
      },
      select: { id: true, dedupeKey: true, status: true, attempts: true },
    });
    const diff = diffEvents(stored, desired);
    let deleted = 0;
    if (diff.deleteIds.length > 0) {
      const result = await tx.reminderEvent.deleteMany({
        where: {
          id: { in: diff.deleteIds },
          status: 'PENDING',
          attempts: 0,
        },
      });
      deleted = result.count;
    }
    let inserted = 0;
    if (diff.insert.length > 0 && facts !== null) {
      const companyId = facts.companyId;
      const result = await tx.reminderEvent.createMany({
        data: diff.insert.map((event) => ({
          companyId,
          ruleId: event.ruleId,
          ruleVersion: event.ruleVersion,
          subject,
          ...subjectLink(subject, id),
          recipientId: event.recipientId,
          contactId: event.contactId,
          channel: event.channel,
          fireAt: event.fireAt,
          nextAttemptAt: event.fireAt,
          groupKey: event.groupKey,
          dedupeKey: event.dedupeKey,
        })),
        skipDuplicates: true,
      });
      inserted = result.count;
    }
    return { inserted, deleted };
  }

  // --- the change feed -----------------------------------------------------

  private async feed(
    resolver: ReminderResolver,
    options: PlanOptions,
    summary: PlanSummary,
  ): Promise<void> {
    const { subject } = resolver;
    const now = options.now ?? new Date();
    const watermark = this.watermarks.get(subject);
    try {
      const ids = new Set<string>(
        [...this.retries.keys()]
          .filter((key) => key.startsWith(`${subject}:`))
          .map((key) => key.slice(subject.length + 1)),
      );
      const fullPass = this.fullPasses.get(subject);
      const full =
        watermark === undefined ||
        fullPass === undefined ||
        now.getTime() - fullPass.getTime() >= REMINDER_FULL_PASS_MS;
      if (full) {
        // After a start nothing is known, and settings without a change feed
        // (days off) may have moved: plan everything that is open.
        await this.eachOpen(resolver, options, summary);
      } else {
        const since = new Date(watermark.getTime() - REMINDER_FEED_OVERLAP_MS);
        let after: string | null = null;
        for (;;) {
          const page = await resolver.changedSince(
            since,
            after,
            REMINDER_FEED_PAGE,
          );
          for (const changed of page) ids.add(changed.id);
          const last = page[page.length - 1];
          if (page.length < REMINDER_FEED_PAGE || last === undefined) break;
          after = last.id;
        }
      }
      for (const id of ids) {
        if (this.stopped) return;
        await this.planOne(subject, id, options, summary);
      }
      if (this.stopped) return;
      if (full) this.fullPasses.set(subject, now);
      // Changes made while this ran are caught by the overlap of the next run.
      this.watermarks.set(subject, now);
    } catch (error) {
      this.logger.error(
        `[reminders:feed] subject=${subject} ${describeError(error)}`,
      );
    }
  }

  private async eachOpen(
    resolver: ReminderResolver,
    options: PlanOptions,
    summary: PlanSummary,
  ): Promise<void> {
    const companies = await this.prisma.company.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    for (const company of companies) {
      let after: string | null = null;
      for (;;) {
        const ids = await resolver.openIds(
          company.id,
          after,
          REMINDER_FEED_PAGE,
        );
        for (const id of ids) {
          if (this.stopped) return;
          await this.planOne(resolver.subject, id, options, summary);
        }
        const last = ids[ids.length - 1];
        if (ids.length < REMINDER_FEED_PAGE || last === undefined) break;
        after = last;
      }
    }
  }

  /** Plans one subject; a failure is counted, logged by id, and tried again next run. */
  private async planOne(
    subject: ReminderSubject,
    id: string,
    options: PlanOptions,
    summary: PlanSummary,
  ): Promise<boolean> {
    const key = `${subject}:${id}`;
    try {
      await this.planSubject(subject, id, options);
      this.retries.delete(key);
      summary.planned += 1;
      return true;
    } catch (error) {
      summary.failed += 1;
      const failures = (this.retries.get(key) ?? 0) + 1;
      if (failures >= SUBJECT_RETRY_MAX) this.retries.delete(key);
      else this.retries.set(key, failures);
      this.logger.error(
        `[reminders:plan] subject=${subject} id=${id} ${describeError(error)}`,
      );
      return false;
    }
  }

  // --- rule changes ----------------------------------------------------------

  /**
   * Rules whose `plannedVersion` is behind: plan that rule only for every
   * open subject of its company, then mark the version done, unless it moved
   * on meanwhile. An unfinished pass runs again.
   */
  private async replanRules(
    options: PlanOptions,
    summary: PlanSummary,
  ): Promise<void> {
    let behind: {
      id: string;
      companyId: string;
      subject: ReminderSubject;
      version: number;
    }[];
    try {
      behind = await this.prisma.$queryRaw`
        SELECT "id", "companyId", "subject", "version" FROM "ReminderRule"
        WHERE "plannedVersion" < "version"
        ORDER BY "updatedAt"
        LIMIT ${RULE_PASS_LIMIT}::int`;
    } catch (error) {
      this.logger.error(`[reminders:rules] ${describeError(error)}`);
      return;
    }
    for (const rule of behind) {
      if (this.stopped) return;
      const resolver = this.registry.find(rule.subject);
      if (resolver === null) continue;
      try {
        let clean = true;
        let after: string | null = null;
        for (;;) {
          const ids = await resolver.openIds(
            rule.companyId,
            after,
            REMINDER_FEED_PAGE,
          );
          for (const id of ids) {
            if (this.stopped) return;
            const done = await this.planOne(
              rule.subject,
              id,
              { ...options, ruleId: rule.id },
              summary,
            );
            clean = clean && done;
          }
          const last = ids[ids.length - 1];
          if (ids.length < REMINDER_FEED_PAGE || last === undefined) break;
          after = last;
        }
        if (clean) {
          await this.prisma.reminderRule.updateMany({
            where: {
              id: rule.id,
              companyId: rule.companyId,
              version: rule.version,
            },
            data: { plannedVersion: rule.version },
          });
        }
      } catch (error) {
        this.logger.error(
          `[reminders:rules] rule=${rule.id} ${describeError(error)}`,
        );
      }
    }
  }

  /** Days off of the company, read once per run. Falls back to the default. */
  private async daysOffOf(
    companyId: string,
    cache: Map<string, readonly number[]> | undefined,
  ): Promise<readonly number[]> {
    const cached = cache?.get(companyId);
    if (cached !== undefined) return cached;
    let daysOff: readonly number[];
    try {
      daysOff = (await this.settings.followUpPlan(companyId)).daysOff;
    } catch {
      // The settings service has already logged the invalid value.
      daysOff = DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
    cache?.set(companyId, daysOff);
    return daysOff;
  }
}
