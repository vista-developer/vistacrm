import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { PlanStopReason } from '../audit/audit.types';
import { companyDay } from '../common/company-time';
import type { AuthUser } from '../common/types/auth-user';
import type { LeadStatus, Prisma } from '../generated/prisma/client';
import { type FollowUpPlanSetting } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import {
  allDayInstant,
  canStartOn,
  dayOf,
  decidePlanChange,
  spaceDates,
  startDates,
} from './follow-up-plan';

export const MSG_PLAN_RUNNING = 'A follow-up plan is already running';
export const MSG_PLAN_OFF = 'The follow-up plan is turned off';
export const MSG_PLAN_CANT_START = "A plan can't start on this lead";
export const MSG_PLAN_NONE = 'No follow-up plan is running';

/** `touched`: the lead's follow-ups changed, so its `nextFollowUpAt` must be saved. */
export type PlanEffect = { touched: boolean; next: Date | null };

const UNTOUCHED: PlanEffect = { touched: false, next: null };

type PlanDb = Pick<Prisma.TransactionClient, 'followUp'>;
type PlanLead = { id: string; ownerId: string };

/**
 * Starts, stops, spaces and opens automatic steps (plan 15, 5.5);
 * `FollowUpsService` only edits and closes the open one. It runs inside the
 * caller's transaction, under the lead's row lock, and never touches the Lead
 * table: it hands back the lead's next date and LeadsService saves it. It does
 * not check permissions; its callers hold the right to change the lead.
 * Titles never enter an audit row or a log.
 */
@Injectable()
export class FollowUpPlanService {
  private readonly logger = new Logger(FollowUpPlanService.name);

  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Earliest due date of the lead's open follow-ups, or null. */
  async nextDue(
    tx: PlanDb,
    companyId: string,
    leadId: string,
  ): Promise<Date | null> {
    const row = await tx.followUp.findFirst({
      where: { companyId, leadId, status: 'OPEN' },
      orderBy: { dueAt: 'asc' },
      select: { dueAt: true },
    });
    return row?.dueAt ?? null;
  }

  /**
   * Called by LeadsService after its guarded status write. `from` was read
   * after the lead's row lock, so a double click finds the status already
   * changed and starts nothing.
   */
  async onStatusChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    change: {
      leadId: string;
      ownerId: string;
      from: LeadStatus;
      to: LeadStatus;
      /** False when the change comes from finishing a step of a plan: that never starts another. */
      mayStart?: boolean;
    },
  ): Promise<PlanEffect> {
    if (change.from === change.to) return UNTOUCHED;
    const planId = await this.runningPlanId(tx, user.companyId, change.leadId);
    const mayStart =
      change.mayStart !== false &&
      change.from === 'NEW' &&
      (change.to === 'ATC' || change.to === 'CONTACTED') &&
      planId === null;
    const setting = mayStart
      ? await this.readSetting(tx, user.companyId)
      : null;
    const decision = decidePlanChange({
      from: change.from,
      to: change.to,
      running: planId !== null,
      enabled: setting?.enabled ?? false,
      startStatuses: setting?.startStatuses ?? [],
    });
    switch (decision.action) {
      case 'NONE':
        return UNTOUCHED;
      case 'START':
        if (setting === null) return UNTOUCHED;
        await this.insertSteps(
          tx,
          user,
          { id: change.leadId, ownerId: change.ownerId },
          setting,
          'STATUS',
        );
        break;
      case 'STOP':
        if (planId === null) return UNTOUCHED;
        await this.stopSteps(
          tx,
          user,
          change.leadId,
          planId,
          decision.mode,
          decision.reason,
        );
        break;
      default: {
        const unreachable: never = decision;
        return unreachable;
      }
    }
    return {
      touched: true,
      next: await this.nextDue(tx, user.companyId, change.leadId),
    };
  }

  /** Start by hand, on a lead the caller may edit. 409 for every refusal. */
  async startByHand(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    lead: PlanLead & { status: LeadStatus },
  ): Promise<PlanEffect> {
    if ((await this.runningPlanId(tx, user.companyId, lead.id)) !== null) {
      throw new ConflictException(MSG_PLAN_RUNNING);
    }
    const setting = await this.readSetting(tx, user.companyId);
    if (setting === null || !setting.enabled) {
      throw new ConflictException(MSG_PLAN_OFF);
    }
    if (!canStartOn(lead.status)) {
      throw new ConflictException(MSG_PLAN_CANT_START);
    }
    await this.insertSteps(tx, user, lead, setting, 'MANUAL');
    return {
      touched: true,
      next: await this.nextDue(tx, user.companyId, lead.id),
    };
  }

  /**
   * Cancels the open and waiting steps. By hand it is a 409 when nothing runs;
   * for archive and conversion it is a quiet no-op.
   */
  async stop(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    reason: Extract<PlanStopReason, 'MANUAL' | 'ARCHIVED' | 'CONVERTED'>,
  ): Promise<PlanEffect> {
    const planId = await this.runningPlanId(tx, user.companyId, leadId);
    if (planId === null) {
      if (reason === 'MANUAL') throw new ConflictException(MSG_PLAN_NONE);
      return UNTOUCHED;
    }
    await this.stopSteps(tx, user, leadId, planId, 'CANCEL', reason);
    return {
      touched: true,
      next: await this.nextDue(tx, user.companyId, leadId),
    };
  }

  /**
   * After the current step was closed: the waiting steps get the dates that
   * closing it today allows (the one date rule, after today) and the first of
   * them opens. Returns its id, or null when the plan is over.
   */
  async openNext(
    tx: PlanDb,
    companyId: string,
    planId: string,
    timeZone: string,
    now: Date,
  ): Promise<string | null> {
    const waiting = await this.waitingSteps(tx, companyId, planId);
    const first = waiting[0];
    if (first === undefined) return null;
    const dates = spaceDates(
      waiting.map((step) => dayOf(step.dueAt, timeZone)),
      companyDay(now, timeZone),
      first.daysOff,
    );
    await this.writeDates(tx, waiting, dates, timeZone);
    await tx.followUp.update({
      where: { id: first.id },
      data: { status: 'OPEN' },
    });
    return first.id;
  }

  /** The current step got `afterDay` as its date: the waiting ones follow it. */
  async respaceAfter(
    tx: PlanDb,
    companyId: string,
    planId: string,
    afterDay: string,
    timeZone: string,
  ): Promise<void> {
    const waiting = await this.waitingSteps(tx, companyId, planId);
    const first = waiting[0];
    if (first === undefined) return;
    const dates = spaceDates(
      waiting.map((step) => dayOf(step.dueAt, timeZone)),
      afterDay,
      first.daysOff,
    );
    await this.writeDates(tx, waiting, dates, timeZone);
  }

  /** The lead changed owner: its open and waiting steps go with it. */
  async followLead(
    tx: PlanDb,
    companyId: string,
    leadIds: string[],
    newOwnerId: string,
  ): Promise<void> {
    if (leadIds.length === 0) return;
    await tx.followUp.updateMany({
      where: {
        companyId,
        leadId: { in: leadIds },
        planId: { not: null },
        status: { in: ['OPEN', 'WAITING'] },
      },
      data: { assigneeId: newOwnerId },
    });
  }

  // --- helpers ---------------------------------------------------------------

  private async runningPlanId(
    tx: PlanDb,
    companyId: string,
    leadId: string,
  ): Promise<string | null> {
    const row = await tx.followUp.findFirst({
      where: {
        companyId,
        leadId,
        planId: { not: null },
        status: { in: ['OPEN', 'WAITING'] },
      },
      select: { planId: true },
    });
    return row?.planId ?? null;
  }

  /** A setting that does not parse is logged and starts nothing (5.5). */
  private async readSetting(
    tx: Prisma.TransactionClient,
    companyId: string,
  ): Promise<FollowUpPlanSetting | null> {
    try {
      return await this.settings.followUpPlan(companyId, tx);
    } catch (error) {
      if (error instanceof InternalServerErrorException) {
        this.logger.error(
          `[follow-up-plan:readSetting] invalid setting company=${companyId}`,
        );
        return null;
      }
      throw error;
    }
  }

  private async insertSteps(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    lead: PlanLead,
    setting: FollowUpPlanSetting,
    reason: 'STATUS' | 'MANUAL',
  ): Promise<void> {
    const zone = user.company.timezone;
    const planId = randomUUID();
    const days = startDates(
      companyDay(new Date(), zone),
      setting.steps.map((step) => step.day),
      setting.daysOff,
    );
    await tx.followUp.createMany({
      data: setting.steps.map((step, index) => ({
        companyId: user.companyId,
        type: step.type,
        title: step.title,
        assigneeId: lead.ownerId,
        createdById: null,
        dueAt: allDayInstant(days[index] ?? '', zone),
        allDay: true,
        status: index === 0 ? ('OPEN' as const) : ('WAITING' as const),
        leadId: lead.id,
        planId,
        planStep: index + 1,
        daysOff: [...setting.daysOff],
      })),
    });
    await this.audit.record(tx, user, [
      {
        action: 'lead.follow_ups_started',
        entityId: lead.id,
        after: { planId, steps: setting.steps.length, reason },
      },
    ]);
    this.logger.log(
      `[follow-up-plan:start] actor=${user.id} lead=${lead.id} plan=${planId} steps=${setting.steps.length} reason=${reason}`,
    );
  }

  private async stopSteps(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    planId: string,
    mode: 'DELETE' | 'CANCEL',
    reason: PlanStopReason,
  ): Promise<void> {
    const where = {
      companyId: user.companyId,
      leadId,
      planId,
      status: { in: ['OPEN' as const, 'WAITING' as const] },
    };
    const left =
      mode === 'DELETE'
        ? (await tx.followUp.deleteMany({ where })).count
        : (
            await tx.followUp.updateMany({
              where,
              data: {
                status: 'CANCELLED',
                outcome: null,
                closedAt: new Date(),
                closedById: user.id,
              },
            })
          ).count;
    await this.audit.record(tx, user, [
      {
        action: 'lead.follow_ups_stopped',
        entityId: leadId,
        before: { planId, left },
        after: { reason },
      },
    ]);
    this.logger.log(
      `[follow-up-plan:stop] actor=${user.id} lead=${leadId} plan=${planId} left=${left} reason=${reason}`,
    );
  }

  private waitingSteps(
    tx: PlanDb,
    companyId: string,
    planId: string,
  ): Promise<{ id: string; dueAt: Date; daysOff: number[] }[]> {
    return tx.followUp.findMany({
      where: { companyId, planId, status: 'WAITING' },
      orderBy: { planStep: 'asc' },
      select: { id: true, dueAt: true, daysOff: true },
    });
  }

  private async writeDates(
    tx: PlanDb,
    steps: { id: string; dueAt: Date }[],
    days: string[],
    timeZone: string,
  ): Promise<void> {
    for (const [index, step] of steps.entries()) {
      const day = days[index];
      if (day === undefined) continue;
      const dueAt = allDayInstant(day, timeZone);
      if (dueAt.getTime() === step.dueAt.getTime()) continue;
      await tx.followUp.update({
        where: { id: step.id },
        data: { dueAt, allDay: true },
      });
    }
  }
}
