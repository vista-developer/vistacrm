import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import type { MetaConfig } from '../common/config/env';
import {
  DEFAULT_TX_OPTIONS,
  META_IGNORED_RETENTION_DAYS,
  META_HOUSEKEEPING_INTERVAL_MS,
  META_INTAKE_BACKOFF_MAX_MS,
  META_INTAKE_BATCH,
  META_INTAKE_FIRST_RUN_MS,
  META_INTAKE_LEASE_MS,
  META_INTAKE_MAX_ATTEMPTS,
  META_INTAKE_POLL_MS,
} from '../common/constants';
import { openSecret } from '../common/crypto/secret-box';
import { isDeadlock } from '../common/db-helpers';
import { describeSafeError } from '../common/errors/describe-error';
import {
  PermissionModule,
  type MetaIgnoreReason,
  type MetaProblem,
  type Prisma,
} from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { MetaAlertsService } from './meta-alerts.service';
import {
  applyFieldMap,
  isTestLead,
  readFieldMap,
  readQuestions,
} from './meta-field-map';
import {
  META_GRAPH,
  MetaGraphError,
  type MetaGraph,
  type MetaLeadRecord,
} from './meta-graph';
import { pageAad } from './meta-leads.service';
import { META_CONFIG } from './meta-leads.tokens';

const LEADS = PermissionModule.LEADS;

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/** 60 s, 2 min, 4 min ... up to the cap (plan 28, 5.5). Pure. */
export function backoffMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(60_000 * 2 ** exponent, META_INTAKE_BACKOFF_MAX_MS);
}

type ClaimedEvent = {
  id: string;
  companyId: string;
  leadgenId: string;
  metaPageId: string;
  metaFormId: string;
  attempts: number;
  adId: string | null;
  adsetId: string | null;
};

export type IntakeCounts = {
  claimed: number;
  done: number;
  ignored: number;
  retry: number;
  failed: number;
};

type Outcome =
  | { kind: 'done' }
  | { kind: 'ignored' }
  | { kind: 'retry' }
  | { kind: 'failed' };

/** Nobody could be given the lead: it fails at once, retrying cannot help. */
class NoOwnerError extends Error {
  constructor() {
    super('No owner');
    this.name = 'NoOwnerError';
  }
}

function platformOf(value: string | null): 'fb' | 'ig' | null {
  if (value === 'fb' || value === 'facebook') return 'fb';
  if (value === 'ig' || value === 'instagram') return 'ig';
  return null;
}

/**
 * Turns queued Meta leads into leads (plan 28, 5.5): a database-polled timer
 * like the import runner, no queue. Events are claimed with `FOR UPDATE SKIP
 * LOCKED` and a lease, so two servers never take the same one. A lead and its
 * event's DONE are one transaction; a repeat finds the lead by its intake key.
 * Logs carry ids, counts and short codes only, never a name or an answer.
 */
@Injectable()
export class MetaIntakeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MetaIntakeService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;
  private lastHousekeeping = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly leads: LeadsService,
    private readonly notifications: NotificationsService,
    private readonly alerts: MetaAlertsService,
    @Inject(META_CONFIG) private readonly config: MetaConfig | null,
    @Inject(META_GRAPH) private readonly graph: MetaGraph,
  ) {}

  onModuleInit(): void {
    if (isTestRun() || this.config === null) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => void this.tick(), META_INTAKE_POLL_MS);
      this.every.unref();
    }, META_INTAKE_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** One run at a time; never throws. */
  async tick(): Promise<IntakeCounts> {
    const counts: IntakeCounts = {
      claimed: 0,
      done: 0,
      ignored: 0,
      retry: 0,
      failed: 0,
    };
    if (this.running || this.config === null) return counts;
    this.running = true;
    try {
      const events = await this.claim();
      counts.claimed = events.length;
      for (const event of events) {
        try {
          const outcome = await this.process(event);
          counts[
            outcome.kind === 'done'
              ? 'done'
              : outcome.kind === 'ignored'
                ? 'ignored'
                : outcome.kind === 'retry'
                  ? 'retry'
                  : 'failed'
          ] += 1;
        } catch (error) {
          this.logger.error(
            `[meta:intake] event=${event.id} ${describeSafeError(error)}`,
          );
        }
      }
      if (counts.claimed > 0) {
        this.logger.log(
          `[meta:intake] claimed=${counts.claimed} done=${counts.done} ignored=${counts.ignored} retry=${counts.retry} failed=${counts.failed}`,
        );
      }
      await this.housekeeping();
    } catch (error) {
      this.logger.error(`[meta:intake] ${describeSafeError(error)}`);
    } finally {
      this.running = false;
    }
    return counts;
  }

  // --- claim -------------------------------------------------------------------

  /**
   * Pending events whose connection is CONNECTED (a connection that needs
   * reconnecting is skipped, so its events wait without using attempts), leased
   * for `META_INTAKE_LEASE_MS` with one more attempt counted.
   */
  private claim(): Promise<ClaimedEvent[]> {
    return this.prisma.$transaction(async (tx) => {
      const picked = await tx.$queryRaw<{ id: string }[]>`
        SELECT e."id" FROM "MetaLeadEvent" e
        JOIN "MetaConnection" c ON c."companyId" = e."companyId"
        WHERE e."status" = 'PENDING' AND e."nextAttemptAt" <= now()
          AND c."status" = 'CONNECTED'
        ORDER BY e."nextAttemptAt", e."id"
        LIMIT ${META_INTAKE_BATCH}
        FOR UPDATE OF e SKIP LOCKED`;
      if (picked.length === 0) return [];
      return tx.metaLeadEvent.updateManyAndReturn({
        where: { id: { in: picked.map((row) => row.id) } },
        data: {
          attempts: { increment: 1 },
          nextAttemptAt: new Date(Date.now() + META_INTAKE_LEASE_MS),
        },
        select: {
          id: true,
          companyId: true,
          leadgenId: true,
          metaPageId: true,
          metaFormId: true,
          attempts: true,
          adId: true,
          adsetId: true,
        },
      });
    }, DEFAULT_TX_OPTIONS);
  }

  // --- one event ----------------------------------------------------------------

  private async process(event: ClaimedEvent): Promise<Outcome> {
    const page = await this.prisma.metaPage.findUnique({
      where: {
        companyId_metaPageId: {
          companyId: event.companyId,
          metaPageId: event.metaPageId,
        },
      },
      include: { connection: true },
    });
    if (page === null || !page.isSelected) {
      return this.ignore(event, 'PAGE_OFF');
    }
    const form = await this.prisma.metaLeadForm.findUnique({
      where: {
        companyId_metaFormId: {
          companyId: event.companyId,
          metaFormId: event.metaFormId,
        },
      },
    });
    if (form === null || !form.isEnabled) return this.ignore(event, 'FORM_OFF');
    const connection = page.connection;
    if (connection.status !== 'CONNECTED') return this.release(event);
    if (page.tokenCipher === null || this.config === null) {
      return this.fail(event, 'NO_PAGE_TOKEN');
    }

    let token: string;
    try {
      token = openSecret(
        this.config.encryptionKey,
        page.tokenCipher,
        pageAad(page.companyId, page.id),
      );
    } catch {
      this.logger.error(`[meta:openSecret] failed connection=${connection.id}`);
      await this.alerts.markNeedsReconnect(connection, 'TOKEN_INVALID');
      return this.release(event);
    }

    let lead: MetaLeadRecord;
    try {
      lead = await this.graph.lead(event.leadgenId, token);
    } catch (error) {
      return this.onGraphError(event, connection, error);
    }

    const mapped = applyFieldMap({
      questions: readQuestions(form.questions),
      fieldMap: readFieldMap(form.fieldMap),
      fieldData: lead.fieldData,
      fallbackName:
        platformOf(lead.platform) === 'ig' ? 'Instagram lead' : 'Facebook lead',
    });
    const platform = platformOf(lead.platform);
    try {
      const created = await this.createLead(event, {
        form,
        connection,
        lead,
        mapped,
        platform,
      });
      if (created.redirectedTo !== null) {
        await this.noticeRedirected(
          event.companyId,
          form,
          created.redirectedTo,
        );
      }
      return { kind: 'done' };
    } catch (error) {
      if (error instanceof NoOwnerError)
        return this.fail(event, 'NO_OWNER', true);
      this.logger.error(
        `[meta:intake] event=${event.id} create ${describeSafeError(error)}`,
      );
      return this.fail(event, 'CREATE_FAILED');
    }
  }

  /** The lead and the event's DONE in one transaction; retried once on a deadlock. */
  private async createLead(
    event: ClaimedEvent,
    input: {
      form: Prisma.MetaLeadFormGetPayload<object>;
      connection: { id: string; fallbackOwnerId: string | null };
      lead: MetaLeadRecord;
      mapped: ReturnType<typeof applyFieldMap>;
      platform: 'fb' | 'ig' | null;
    },
  ): Promise<{ redirectedTo: string | null }> {
    const run = (): Promise<{ redirectedTo: string | null }> =>
      this.prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<
          { status: string; attempts: number }[]
        >`
          SELECT "status"::text AS "status", "attempts" FROM "MetaLeadEvent"
          WHERE "id" = ${event.id}::uuid FOR UPDATE`;
        // Another server finished it, or it was claimed again.
        if (
          row === undefined ||
          row.status !== 'PENDING' ||
          row.attempts !== event.attempts
        ) {
          return { redirectedTo: null };
        }
        const intakeKey = `meta:${event.leadgenId}`;
        let leadId = await this.leads.idByIntakeKey(
          tx,
          event.companyId,
          intakeKey,
        );
        let redirectedTo: string | null = null;
        if (leadId === null) {
          const ownerId = await this.pickOwner(tx, event.companyId, [
            input.form.holdingOwnerId,
            input.connection.fallbackOwnerId,
          ]);
          if (ownerId === null) throw new NoOwnerError();
          if (ownerId !== input.form.holdingOwnerId) redirectedTo = ownerId;
          leadId = await this.leads.intakeWithin(tx, {
            companyId: event.companyId,
            ownerId,
            sourceId: input.form.sourceId,
            intakeKey,
            name: input.mapped.name,
            email: input.mapped.email,
            phone: input.mapped.phone,
            companyName: input.mapped.companyName,
            jobTitle: input.mapped.jobTitle,
            requirement: input.mapped.requirement,
            answers: input.mapped.answers,
            assignPending: true,
            audit: {
              via: 'META',
              metaFormId: input.form.id,
              metaEventId: event.id,
            },
          });
          await this.noticeOwner(tx, {
            companyId: event.companyId,
            ownerId,
            leadId,
            leadName: input.mapped.name,
            formName: input.form.name,
            platform: input.platform,
          });
        }
        await tx.metaLeadEvent.update({
          where: { id: event.id },
          data: {
            status: 'DONE',
            leadId,
            formId: input.form.id,
            processedAt: new Date(),
            platform: input.platform,
            isOrganic: input.lead.isOrganic,
            isTest: isTestLead(input.lead.fieldData),
            adId: input.lead.adId ?? event.adId,
            adsetId: input.lead.adsetId ?? event.adsetId,
            campaignId: input.lead.campaignId,
            metaCreatedAt: input.lead.createdTime,
            lastErrorCode: null,
          },
        });
        return { redirectedTo };
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  /** The holding person, then the connection's fallback, then the oldest Super Admin. */
  private async pickOwner(
    tx: Prisma.TransactionClient,
    companyId: string,
    first: readonly (string | null)[],
  ): Promise<string | null> {
    const tried = new Set<string>();
    const candidates = [
      ...first,
      await this.users.oldestSuperAdminId(companyId),
    ];
    for (const id of candidates) {
      if (id === null || tried.has(id)) continue;
      tried.add(id);
      if (await this.users.lockIntakeOwner(tx, companyId, id, [LEADS])) {
        return id;
      }
    }
    return null;
  }

  /** A bell notice to whoever now holds the lead, only if they may open it. */
  private async noticeOwner(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      ownerId: string;
      leadId: string;
      leadName: string;
      formName: string;
      platform: 'fb' | 'ig' | null;
    },
  ): Promise<void> {
    const person = await this.users.recipientFor(
      input.companyId,
      input.ownerId,
      tx,
    );
    if (
      person === null ||
      !person.isActive ||
      !hasPermission(person.access, LEADS, 'view')
    ) {
      return;
    }
    await this.notifications.create(
      {
        companyId: input.companyId,
        userId: person.id,
        kind: 'NEW_LEAD',
        title:
          input.platform === 'ig'
            ? 'New Instagram lead to assign'
            : 'New Facebook lead to assign',
        body: `${input.leadName} · ${input.formName}`,
        link: `/leads/${input.leadId}`,
        dedupeKey: `meta-lead:${input.leadId}`,
      },
      tx,
    );
  }

  /** One notice per form per day when the holding person could not receive the lead. */
  private async noticeRedirected(
    companyId: string,
    form: { id: string; name: string },
    ownerId: string,
  ): Promise<void> {
    const names = await this.users.refsByIds(companyId, [ownerId]);
    await this.alerts.notifyAdmins(companyId, {
      title: 'Choose a new holding person',
      body: `The person holding leads from ${form.name} can no longer hold them, so new leads went to ${names.get(ownerId)?.name ?? 'someone else'}. Choose another holding person.`,
      dedupeKey: `meta:form:${form.id}:holder:${new Date().toISOString().slice(0, 10)}`,
    });
  }

  // --- outcomes ------------------------------------------------------------------

  private async ignore(
    event: ClaimedEvent,
    reason: MetaIgnoreReason,
  ): Promise<Outcome> {
    await this.prisma.metaLeadEvent.updateMany({
      where: { id: event.id, status: 'PENDING' },
      data: {
        status: 'IGNORED',
        ignoredReason: reason,
        processedAt: new Date(),
      },
    });
    return { kind: 'ignored' };
  }

  /** Back to waiting without using an attempt (the connection needs reconnecting). */
  private async release(event: ClaimedEvent): Promise<Outcome> {
    await this.prisma.metaLeadEvent.updateMany({
      where: { id: event.id, status: 'PENDING' },
      data: { attempts: { decrement: 1 }, nextAttemptAt: new Date() },
    });
    return { kind: 'retry' };
  }

  private async onGraphError(
    event: ClaimedEvent,
    connection: { id: string; companyId: string },
    error: unknown,
  ): Promise<Outcome> {
    if (!(error instanceof MetaGraphError)) {
      return this.fail(event, 'ERROR');
    }
    const problem = ((): MetaProblem | null => {
      switch (error.kind) {
        case 'TOKEN_INVALID':
          return 'TOKEN_INVALID';
        case 'APP_REMOVED':
          return 'APP_REMOVED';
        case 'PERMISSION':
          return 'PERMISSIONS_MISSING';
        case 'LEADS_ACCESS':
          return 'LEADS_ACCESS_DENIED';
        case 'NOT_FOUND':
        case 'RATE_LIMIT':
        case 'TEMPORARY':
        case 'OTHER':
          return null;
        default: {
          const unreachable: never = error.kind;
          return unreachable;
        }
      }
    })();
    if (error.kind === 'NOT_FOUND') {
      return this.ignore(event, 'DELETED_AT_META');
    }
    if (problem !== null) {
      await this.alerts.markNeedsReconnect(connection, problem);
      return this.release(event);
    }
    return this.fail(event, error.shortCode);
  }

  /** Back-off while attempts remain; then FAILED and one notice per form per day. */
  private async fail(
    event: ClaimedEvent,
    code: string,
    final = false,
  ): Promise<Outcome> {
    this.logger.warn(`[meta:intake] event=${event.id} code=${code}`);
    if (!final && event.attempts < META_INTAKE_MAX_ATTEMPTS) {
      await this.prisma.metaLeadEvent.updateMany({
        where: { id: event.id, status: 'PENDING' },
        data: {
          nextAttemptAt: new Date(Date.now() + backoffMs(event.attempts)),
          lastErrorCode: code,
        },
      });
      return { kind: 'retry' };
    }
    await this.prisma.metaLeadEvent.updateMany({
      where: { id: event.id, status: 'PENDING' },
      data: {
        status: 'FAILED',
        lastErrorCode: code,
        processedAt: new Date(),
      },
    });
    const form = await this.prisma.metaLeadForm.findUnique({
      where: {
        companyId_metaFormId: {
          companyId: event.companyId,
          metaFormId: event.metaFormId,
        },
      },
      select: { id: true, name: true },
    });
    await this.alerts.notifyAdmins(event.companyId, {
      title: 'Facebook leads could not be added',
      body: `Leads from ${form?.name ?? 'a form'} could not be added. Open the integration to see why and retry.`,
      dedupeKey: `meta:form:${form?.id ?? event.metaFormId}:failed:${new Date().toISOString().slice(0, 10)}`,
    });
    return { kind: 'failed' };
  }

  // --- house-keeping -------------------------------------------------------------

  /** Once an hour: spent sign-in states, and skipped events past their retention. */
  private async housekeeping(): Promise<void> {
    const now = Date.now();
    if (now - this.lastHousekeeping < META_HOUSEKEEPING_INTERVAL_MS) return;
    this.lastHousekeeping = now;
    try {
      const states = await this.prisma.metaOAuthState.deleteMany({
        where: { expiresAt: { lt: new Date(now - 86_400_000) } },
      });
      const ignored = await this.prisma.metaLeadEvent.deleteMany({
        where: {
          status: 'IGNORED',
          updatedAt: {
            lt: new Date(now - META_IGNORED_RETENTION_DAYS * 86_400_000),
          },
        },
      });
      this.logger.log(
        `[meta:housekeeping] states=${states.count} ignored=${ignored.count}`,
      );
    } catch (error) {
      this.logger.error(`[meta:housekeeping] ${describeSafeError(error)}`);
    }
  }
}
