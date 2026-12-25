import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import type { AuditActor } from '../audit/audit.types';
import { CLIENT_URL } from '../auth/auth.tokens';
import { hasPermission } from '../common/authorization/has-permission';
import type { MetaConfig } from '../common/config/env';
import {
  DEFAULT_TX_OPTIONS,
  META_OAUTH_STATE_TTL_MS,
  META_PAGES_MAX,
} from '../common/constants';
import { openSecret, sealSecret } from '../common/crypto/secret-box';
import {
  hasCode,
  isDeadlock,
  lockCompany,
  p2002Targets,
} from '../common/db-helpers';
import { describeSafeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  type MetaConnection,
  type MetaEventStatus,
  type MetaLeadEvent,
  type MetaLeadForm,
  type MetaPage,
  type Prisma,
} from '../generated/prisma/client';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type { ListMetaEventsDto } from './dto/list-meta-events.dto';
import type { UpdateMetaFormDto } from './dto/update-meta-form.dto';
import { MetaAlertsService } from './meta-alerts.service';
import {
  completeFieldMap,
  defaultFieldMap,
  fieldMapProblem,
  mergeFieldMap,
  readFieldMap,
  readQuestions,
  type MetaFieldMapItem,
} from './meta-field-map';
import {
  META_GRAPH,
  MetaGraphError,
  type MetaBusinessRecord,
  type MetaGraph,
  type MetaPageRecord,
} from './meta-graph';
import { META_CONFIG } from './meta-leads.tokens';
import type {
  MetaEventItem,
  MetaFormItem,
  MetaFormProblem,
  MetaIntegrationState,
  MetaPageItem,
  Paginated,
  UserRef,
} from './meta-leads.types';

const LEADS = PermissionModule.LEADS;
const INTEGRATIONS = PermissionModule.INTEGRATIONS;

export const MSG_NOT_SET_UP =
  'The Meta integration is not set up on the server';
const MSG_LOAD_FAILED = 'Failed to load the Meta integration';
const MSG_SAVE_FAILED = 'Failed to save the Meta integration';
const MSG_BAD_STATE =
  'This sign-in link has expired or was already used. Start again.';
const MSG_BAD_CODE = 'Facebook did not accept the sign-in. Start again.';
const MSG_NO_ANSWER = 'Facebook did not answer. Try again in a minute.';
const MSG_OTHER_ACCOUNT =
  'Facebook is connected by another account. Disconnect it first.';
const MSG_NOT_CONNECTED = 'Not connected';
const MSG_RECONNECT = 'Reconnect Facebook first';
const MSG_PAGE_GONE =
  'This Page is not available to the connected Facebook account. Reconnect with an account that manages it.';
const MSG_PAGE_TAKEN =
  'This Page is already receiving leads in another company';
const MSG_PAGE_NOT_FOUND = 'Page not found';
const MSG_FORM_NOT_FOUND = 'Form not found';
const MSG_EVENT_NOT_FOUND = 'Not found';
const MSG_PAGE_OFF = 'Switch the Page on first';
const MSG_NEEDS_HOLDER = 'Choose who holds new leads until they are assigned';
const MSG_BAD_SOURCE = 'Choose an active lead source';
const MSG_FORM_CHANGED =
  'This form changed on Facebook. Refresh the forms and try again.';
const MSG_NOT_RETRYABLE =
  'Only failed or skipped-because-off leads can be retried';
const MSG_ASSIGNEE_INVALID =
  'Choose an active person who can hold leads and is in your reach';

/** Needed to read leads and manage Pages; `business_management` only finds Business-owned Pages. */
export const META_REQUIRED_PERMISSIONS: readonly string[] = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'pages_manage_ads',
  'leads_retrieval',
];
const BUSINESS_PERMISSION = 'business_management';
const META_QUESTIONS_MAX = 50;
const AUDIT_FORM_FIELDS = ['enabled', 'sourceId', 'holdingOwnerId', 'fieldMap'];

const DAY_MS = 86_400_000;

export const connectionAad = (companyId: string, id: string): string =>
  `${companyId}:MetaConnection:${id}`;
export const pageAad = (companyId: string, id: string): string =>
  `${companyId}:MetaPage:${id}`;

const hashOf = (state: string): string =>
  createHash('sha256').update(state).digest('hex');

/** The last error code in plain words (plan 28, 4.1). */
export function errorWords(code: string | null): string | null {
  if (code === null) return null;
  switch (code) {
    case 'NO_OWNER':
      return 'Nobody could be given this lead. Choose a holding person who can own leads.';
    case 'NO_PAGE_TOKEN':
      return 'The Page is not available to the connected Facebook account.';
    case 'HTTP_TIMEOUT':
      return 'Facebook did not answer.';
    case 'GRAPH_190':
      return 'Facebook stopped accepting the connection.';
    case 'GRAPH_4':
    case 'GRAPH_17':
    case 'GRAPH_32':
    case 'GRAPH_613':
      return 'Facebook asked us to slow down.';
    default:
      return 'Something went wrong while adding this lead.';
  }
}

function subscribeWords(code: string | null): string | null {
  return code === null
    ? null
    : 'Facebook did not let us turn on lead delivery for this Page. Reconnect and try again.';
}

type PageWithForms = MetaPage & { forms: MetaLeadForm[] };

type FacebookFacts = {
  token: string;
  facebookUserId: string;
  facebookUserName: string;
  grantedNames: string[];
  pages: MetaPageRecord[];
  userTokenExpiresAt: Date | null;
  dataAccessExpiresAt: Date | null;
};

type FormLookups = {
  users: Map<string, UserRef>;
  sources: Map<string, { id: string; name: string; isActive: boolean }>;
  eligible: Set<string>;
  stats: Map<string, { count: number; last: Date | null }>;
};

/**
 * Settings → Integrations → Meta (plan 28, 5.1 to 5.3 and 5.8). Everything is
 * scoped to the signed-in person's company. Access keys are sealed on the way
 * in, opened only to call Graph, and never returned, logged or audited.
 */
@Injectable()
export class MetaLeadsService {
  private readonly logger = new Logger(MetaLeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly sources: LeadSourcesService,
    private readonly leads: LeadsService,
    private readonly alerts: MetaAlertsService,
    @Inject(META_CONFIG) private readonly config: MetaConfig | null,
    @Inject(META_GRAPH) private readonly graph: MetaGraph,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  private need(): MetaConfig {
    if (this.config === null) {
      throw new ServiceUnavailableException(MSG_NOT_SET_UP);
    }
    return this.config;
  }

  private redirectUri(): string {
    return `${this.clientUrl}/settings/integrations/meta/callback`;
  }

  // --- state ------------------------------------------------------------------

  async state(user: AuthUser): Promise<MetaIntegrationState> {
    try {
      if (this.config === null) return this.emptyState(false);
      return await this.buildState(user.companyId);
    } catch (error) {
      throw this.fail('state', error, MSG_LOAD_FAILED);
    }
  }

  private emptyState(configured: boolean): MetaIntegrationState {
    return {
      configured,
      status: 'NOT_CONNECTED',
      problem: null,
      missingPermissions: [],
      facebookUserName: null,
      connectedBy: null,
      connectedAt: null,
      dataAccessExpiresAt: null,
      fallbackOwner: null,
      lastWebhookAt: null,
      counts: { waiting: 0, failed: 0, addedLast7Days: 0 },
      pages: [],
    };
  }

  private async buildState(companyId: string): Promise<MetaIntegrationState> {
    const connection = await this.prisma.metaConnection.findUnique({
      where: { companyId },
    });
    if (connection === null) return this.emptyState(true);
    const since = new Date(Date.now() - 7 * DAY_MS);
    const [waiting, failed, added, pages] = await Promise.all([
      this.prisma.metaLeadEvent.count({
        where: { companyId, status: 'PENDING' },
      }),
      this.prisma.metaLeadEvent.count({
        where: { companyId, status: 'FAILED' },
      }),
      this.prisma.metaLeadEvent.count({
        where: { companyId, status: 'DONE', processedAt: { gte: since } },
      }),
      connection.status === 'DISCONNECTED'
        ? Promise.resolve<PageWithForms[]>([])
        : this.prisma.metaPage.findMany({
            where: { companyId, connectionId: connection.id },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            include: { forms: { orderBy: [{ name: 'asc' }, { id: 'asc' }] } },
          }),
    ]);
    const forms = pages.flatMap((page) => (page.isSelected ? page.forms : []));
    const lookups = await this.lookups(companyId, forms, [
      connection.connectedById,
      connection.fallbackOwnerId,
    ]);
    return {
      configured: true,
      status: connection.status,
      problem: connection.problem,
      missingPermissions: connection.missingPermissions,
      facebookUserName: connection.facebookUserName,
      connectedBy: this.ref(lookups.users, connection.connectedById),
      connectedAt: connection.connectedAt?.toISOString() ?? null,
      dataAccessExpiresAt:
        connection.dataAccessExpiresAt?.toISOString() ?? null,
      fallbackOwner: this.ref(lookups.users, connection.fallbackOwnerId),
      lastWebhookAt: connection.lastWebhookAt?.toISOString() ?? null,
      counts: { waiting, failed, addedLast7Days: added },
      pages: pages.map((page) => this.toPageItem(page, lookups)),
    };
  }

  private ref(users: Map<string, UserRef>, id: string | null): UserRef | null {
    return id === null ? null : (users.get(id) ?? null);
  }

  /** Everything a list of forms needs from other tables, in a few queries. */
  private async lookups(
    companyId: string,
    forms: readonly MetaLeadForm[],
    extraUserIds: readonly (string | null)[] = [],
  ): Promise<FormLookups> {
    const holderIds = forms
      .map((form) => form.holdingOwnerId)
      .filter((id): id is string => id !== null);
    const userIds = [
      ...holderIds,
      ...forms.map((form) => form.backfillStartedById),
      ...extraUserIds,
    ].filter((id): id is string => id !== null);
    const sourceIds = forms
      .map((form) => form.sourceId)
      .filter((id): id is string => id !== null);
    const formIds = forms.map((form) => form.id);
    const [userRefs, sourceRefs, eligible, stats] = await Promise.all([
      this.users.refsByIds(companyId, userIds),
      this.sources.refsByIds(companyId, sourceIds),
      this.users.eligibleIntakeOwners(companyId, holderIds, [LEADS]),
      formIds.length === 0
        ? Promise.resolve([])
        : this.prisma.metaLeadEvent.groupBy({
            by: ['formId'],
            where: { companyId, status: 'DONE', formId: { in: formIds } },
            _count: { _all: true },
            _max: { processedAt: true },
          }),
    ]);
    return {
      users: userRefs,
      sources: sourceRefs,
      eligible,
      stats: new Map(
        stats.map((row) => [
          row.formId ?? '',
          { count: row._count._all, last: row._max.processedAt },
        ]),
      ),
    };
  }

  private toPageItem(page: PageWithForms, lookups: FormLookups): MetaPageItem {
    return {
      id: page.id,
      metaPageId: page.metaPageId,
      name: page.name,
      businessName: page.businessName,
      available: page.available,
      selected: page.isSelected,
      subscribed: page.isSelected && page.subscribedAt !== null,
      subscribeError: subscribeWords(page.subscribeError),
      formsRefreshedAt: page.formsRefreshedAt?.toISOString() ?? null,
      forms: page.isSelected
        ? page.forms.map((form) => this.toFormItem(form, lookups))
        : [],
    };
  }

  private toFormItem(form: MetaLeadForm, lookups: FormLookups): MetaFormItem {
    const source =
      form.sourceId === null
        ? null
        : (lookups.sources.get(form.sourceId) ?? null);
    const problems: MetaFormProblem[] = [];
    if (form.isEnabled) {
      if (form.holdingOwnerId === null) problems.push('NO_HOLDING_PERSON');
      else if (!lookups.eligible.has(form.holdingOwnerId)) {
        problems.push('HOLDING_PERSON_CANNOT_OWN');
      }
      if (source !== null && !source.isActive) problems.push('SOURCE_INACTIVE');
    }
    if (form.metaStatus !== 'ACTIVE') problems.push('FORM_NOT_ACTIVE_AT_META');
    const stat = lookups.stats.get(form.id);
    return {
      id: form.id,
      metaFormId: form.metaFormId,
      name: form.name,
      metaStatus: form.metaStatus,
      enabled: form.isEnabled,
      source,
      holdingOwner: this.ref(lookups.users, form.holdingOwnerId),
      questions: readQuestions(form.questions),
      fieldMap: readFieldMap(form.fieldMap),
      leadsAdded: stat?.count ?? 0,
      lastLeadAt: stat?.last?.toISOString() ?? null,
      backfill:
        form.backfillStatus === null || form.backfillSince === null
          ? null
          : {
              status: form.backfillStatus,
              since: form.backfillSince.toISOString().slice(0, 10),
              found: form.backfillFound,
              startedBy: this.ref(lookups.users, form.backfillStartedById),
              finishedAt: form.backfillFinishedAt?.toISOString() ?? null,
            },
      problems,
    };
  }

  // --- connect -----------------------------------------------------------------

  async connectStart(user: AuthUser): Promise<{ dialogUrl: string }> {
    this.need();
    try {
      const state = randomBytes(32).toString('base64url');
      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.metaOAuthState.deleteMany({
          where: {
            companyId: user.companyId,
            userId: user.id,
            expiresAt: { lt: now },
          },
        });
        await tx.metaOAuthState.create({
          data: {
            companyId: user.companyId,
            userId: user.id,
            stateHash: hashOf(state),
            expiresAt: new Date(now.getTime() + META_OAUTH_STATE_TTL_MS),
          },
        });
      }, DEFAULT_TX_OPTIONS);
      return { dialogUrl: this.graph.dialogUrl(state, this.redirectUri()) };
    } catch (error) {
      throw this.fail('connectStart', error, MSG_SAVE_FAILED);
    }
  }

  async connectFinish(
    user: AuthUser,
    dto: { code: string; state: string },
  ): Promise<MetaIntegrationState> {
    this.need();
    try {
      await this.useState(user, dto.state);
      const facts = await this.readFacebook(dto.code);
      const existing = await this.prisma.metaConnection.findUnique({
        where: { companyId: user.companyId },
      });
      if (
        existing !== null &&
        existing.status !== 'DISCONNECTED' &&
        existing.facebookUserId !== null &&
        existing.facebookUserId !== facts.facebookUserId
      ) {
        throw new ConflictException(MSG_OTHER_ACCOUNT);
      }
      const reconnected = existing !== null && existing.connectedAt !== null;
      const connectionId = await this.saveConnection(
        user,
        facts,
        existing?.id ?? randomUUID(),
        reconnected,
      );
      await this.resubscribeSelected(user.companyId, connectionId);
      return await this.buildState(user.companyId);
    } catch (error) {
      throw this.fail('connectFinish', error, MSG_SAVE_FAILED);
    }
  }

  /** One use, same person, not expired: otherwise 400 on `state`. */
  private async useState(user: AuthUser, state: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        {
          id: string;
          companyId: string;
          userId: string;
          usedAt: Date | null;
          expiresAt: Date;
        }[]
      >`
        SELECT "id", "companyId", "userId", "usedAt", "expiresAt"
        FROM "MetaOAuthState" WHERE "stateHash" = ${hashOf(state)}
        FOR UPDATE`;
      if (
        row === undefined ||
        row.companyId !== user.companyId ||
        row.userId !== user.id ||
        row.usedAt !== null ||
        row.expiresAt.getTime() < Date.now()
      ) {
        throw fieldError('state', MSG_BAD_STATE);
      }
      await tx.metaOAuthState.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      });
    }, DEFAULT_TX_OPTIONS);
  }

  /** Everything the connect needs from Facebook, before anything is saved. */
  private async readFacebook(code: string): Promise<FacebookFacts> {
    let token: string;
    try {
      token = await this.graph.exchangeCode(code, this.redirectUri());
    } catch (error) {
      throw this.exchangeFailure(error);
    }
    try {
      const [me, granted, facts] = await Promise.all([
        this.graph.me(token),
        this.graph.permissions(token),
        this.graph.debugToken(token).catch((error: unknown) => {
          this.logger.warn(`[meta:connect] debug ${this.codeOf(error)}`);
          return null;
        }),
      ]);
      const grantedNames = granted
        .filter((item) => item.status === 'granted')
        .map((item) => item.permission);
      const missing = META_REQUIRED_PERMISSIONS.filter(
        (name) => !grantedNames.includes(name),
      );
      if (missing.length > 0) {
        throw new BadRequestException(
          `Facebook did not give the permissions the app needs: ${missing.join(', ')}`,
        );
      }
      const pages = await this.listPages(
        token,
        grantedNames.includes(BUSINESS_PERMISSION),
      );
      return {
        token,
        facebookUserId: me.id,
        facebookUserName: me.name,
        grantedNames,
        pages,
        userTokenExpiresAt: facts?.expiresAt ?? null,
        dataAccessExpiresAt: facts?.dataAccessExpiresAt ?? null,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw this.graphFailure(error);
    }
  }

  /** Personal Pages first; Business-owned ones merged in, a Page found twice kept once. */
  private async listPages(
    token: string,
    withBusinesses: boolean,
  ): Promise<MetaPageRecord[]> {
    const personal = await this.graph.accounts(token);
    const byId = new Map<string, MetaPageRecord>();
    if (withBusinesses) {
      let businesses: MetaBusinessRecord[] = [];
      try {
        businesses = await this.graph.businesses(token);
      } catch (error) {
        this.logger.warn(`[meta:connect] businesses ${this.codeOf(error)}`);
      }
      for (const business of businesses) {
        try {
          for (const page of await this.graph.ownedPages(token, business)) {
            byId.set(page.id, page);
          }
        } catch (error) {
          this.logger.warn(`[meta:connect] ownedPages ${this.codeOf(error)}`);
        }
      }
    }
    for (const page of personal) {
      const owned = byId.get(page.id);
      // The key from me/accounts wins; the Business name is kept.
      byId.set(page.id, {
        ...page,
        businessId: owned?.businessId ?? null,
        businessName: owned?.businessName ?? null,
        accessToken: page.accessToken ?? owned?.accessToken ?? null,
      });
    }
    return [...byId.values()].slice(0, META_PAGES_MAX);
  }

  private async saveConnection(
    user: AuthUser,
    facts: FacebookFacts,
    proposedId: string,
    reconnected: boolean,
  ): Promise<string> {
    const config = this.need();
    const companyId = user.companyId;
    let connectionId = proposedId;
    await this.write(async (tx) => {
      await lockCompany(tx, `${companyId}:meta`);
      const current = await tx.metaConnection.findUnique({
        where: { companyId },
      });
      if (
        current !== null &&
        current.status !== 'DISCONNECTED' &&
        current.facebookUserId !== null &&
        current.facebookUserId !== facts.facebookUserId
      ) {
        throw new ConflictException(MSG_OTHER_ACCOUNT);
      }
      connectionId = current?.id ?? proposedId;
      const sealed = sealSecret(
        config.encryptionKey,
        facts.token,
        connectionAad(companyId, connectionId),
      );
      const data = {
        status: 'CONNECTED' as const,
        problem: null,
        problemAt: null,
        missingPermissions: [],
        facebookUserId: facts.facebookUserId,
        facebookUserName: facts.facebookUserName,
        userTokenCipher: sealed,
        userTokenExpiresAt: facts.userTokenExpiresAt,
        dataAccessExpiresAt: facts.dataAccessExpiresAt,
        connectedById: user.id,
        connectedAt: new Date(),
        disconnectedAt: null,
        fallbackOwnerId: current?.fallbackOwnerId ?? user.id,
      };
      if (current === null) {
        await tx.metaConnection.create({
          data: { id: connectionId, companyId, ...data },
        });
      } else {
        await tx.metaConnection.update({
          where: { id: connectionId },
          data,
        });
      }

      const stored = await tx.metaPage.findMany({ where: { companyId } });
      const storedByMeta = new Map(
        stored.map((page) => [page.metaPageId, page]),
      );
      const listed = new Set(facts.pages.map((page) => page.id));
      for (const page of facts.pages) {
        const row = storedByMeta.get(page.id);
        const rowId = row?.id ?? randomUUID();
        const tokenCipher =
          page.accessToken === null
            ? null
            : sealSecret(
                config.encryptionKey,
                page.accessToken,
                pageAad(companyId, rowId),
              );
        const fields = {
          connectionId,
          name: page.name,
          businessId: page.businessId,
          businessName: page.businessName,
          tokenCipher,
          available: tokenCipher !== null,
        };
        if (row === undefined) {
          await tx.metaPage.create({
            data: { id: rowId, companyId, metaPageId: page.id, ...fields },
          });
        } else {
          await tx.metaPage.update({
            where: { id: rowId },
            // A Page that lost its key cannot stay switched on.
            data:
              tokenCipher === null ? { ...fields, isSelected: false } : fields,
          });
          if (tokenCipher === null && row.isSelected) {
            await this.recordPageOff(tx, user, row, 'not_available');
          }
        }
      }
      for (const row of stored) {
        if (listed.has(row.metaPageId)) continue;
        await tx.metaPage.update({
          where: { id: row.id },
          data: { available: false, tokenCipher: null, isSelected: false },
        });
        if (row.isSelected) {
          await this.recordPageOff(tx, user, row, 'not_available');
        }
      }
      await this.audit.record(tx, user, [
        {
          action: reconnected
            ? 'metaconnection.reconnected'
            : 'metaconnection.connected',
          entityId: connectionId,
          after: {
            facebookUserName: facts.facebookUserName,
            pageCount: facts.pages.length,
            grantedPermissions: facts.grantedNames,
          },
        },
      ]);
    });
    this.logger.log(
      `[meta:connect] actor=${user.id} connection=${connectionId} pages=${facts.pages.length}`,
    );
    return connectionId;
  }

  private recordPageOff(
    tx: Prisma.TransactionClient,
    actor: AuditActor,
    page: Pick<MetaPage, 'id' | 'metaPageId' | 'name'>,
    reason: string,
  ): Promise<void> {
    return this.audit.record(tx, actor, [
      {
        action: 'metapage.unselected',
        entityId: page.id,
        after: { metaPageId: page.metaPageId, name: page.name, reason },
      },
    ]);
  }

  /** After a reconnect, Pages that were on get their lead delivery turned on again. Best effort. */
  private async resubscribeSelected(
    companyId: string,
    connectionId: string,
  ): Promise<void> {
    const pages = await this.prisma.metaPage.findMany({
      where: { companyId, connectionId, isSelected: true },
    });
    for (const page of pages) {
      const token = this.openPageToken(page);
      if (token === null) continue;
      try {
        await this.graph.subscribePage(page.metaPageId, token);
        await this.prisma.metaPage.update({
          where: { id: page.id },
          data: { subscribedAt: new Date(), subscribeError: null },
        });
      } catch (error) {
        this.logger.warn(
          `[meta:resubscribe] page=${page.id} ${this.codeOf(error)}`,
        );
        await this.prisma.metaPage.update({
          where: { id: page.id },
          data: { subscribeError: this.codeOf(error) },
        });
      }
    }
  }

  // --- disconnect ---------------------------------------------------------------

  async disconnect(user: AuthUser): Promise<MetaIntegrationState> {
    this.need();
    try {
      const connection = await this.prisma.metaConnection.findUnique({
        where: { companyId: user.companyId },
      });
      if (connection === null || connection.status === 'DISCONNECTED') {
        throw new ConflictException(MSG_NOT_CONNECTED);
      }
      await this.disconnectConnection(connection, user, 'staff', false);
      return await this.buildState(user.companyId);
    } catch (error) {
      throw this.fail('disconnect', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Meta's deauthorize and data deletion callbacks (plan 28, 5.3): the same
   * effect as Disconnect for every connection of that Facebook person, with no
   * signed-in actor. Data deletion also wipes the stored Facebook name and id.
   * Returns the company ids that held a connection (for the deletion record).
   */
  async disconnectFacebookUser(
    facebookUserId: string,
    reason: 'removed_at_facebook' | 'data_deletion',
  ): Promise<string[]> {
    const rows = await this.prisma.metaConnection.findMany({
      where: { facebookUserId },
    });
    const companies: string[] = [];
    for (const connection of rows) {
      companies.push(connection.companyId);
      const actor: AuditActor = { companyId: connection.companyId, id: null };
      const wasConnected = connection.status !== 'DISCONNECTED';
      if (wasConnected) {
        await this.disconnectConnection(
          connection,
          actor,
          reason,
          reason === 'data_deletion',
        );
      } else if (reason === 'data_deletion') {
        await this.prisma.metaConnection.update({
          where: { id: connection.id },
          data: { facebookUserId: null, facebookUserName: null },
        });
      }
      if (wasConnected) {
        const removed = reason === 'removed_at_facebook';
        await this.alerts.notifyAdmins(connection.companyId, {
          title: removed
            ? 'Facebook access was removed'
            : 'Facebook data was deleted',
          body: removed
            ? 'Facebook access was removed. Connect again to keep receiving leads.'
            : 'The person who connected Facebook asked Facebook to delete their data, so the connection was removed. Connect again to keep receiving leads.',
          dedupeKey: `meta:${connection.id}:${removed ? 'APP_REMOVED' : 'DATA_DELETION'}:${new Date().toISOString().slice(0, 10)}`,
        });
      }
    }
    return companies;
  }

  private async disconnectConnection(
    connection: MetaConnection,
    actor: AuditActor,
    reason: 'staff' | 'removed_at_facebook' | 'data_deletion',
    wipeIdentity: boolean,
  ): Promise<void> {
    // Best effort, outside any transaction: stop Facebook sending leads here.
    const selected = await this.prisma.metaPage.findMany({
      where: { connectionId: connection.id, isSelected: true },
    });
    if (reason === 'staff') {
      for (const page of selected) {
        const token = this.openPageToken(page);
        if (token === null) continue;
        try {
          await this.graph.unsubscribePage(page.metaPageId, token);
        } catch (error) {
          this.logger.warn(
            `[meta:disconnect] page=${page.id} ${this.codeOf(error)}`,
          );
        }
      }
    }
    await this.write(async (tx) => {
      await lockCompany(tx, `${connection.companyId}:meta`);
      const now = new Date();
      const moved = await tx.metaConnection.updateMany({
        where: { id: connection.id, status: { not: 'DISCONNECTED' } },
        data: {
          status: 'DISCONNECTED',
          problem: null,
          problemAt: null,
          missingPermissions: [],
          userTokenCipher: null,
          userTokenExpiresAt: null,
          disconnectedAt: now,
          ...(wipeIdentity
            ? { facebookUserId: null, facebookUserName: null }
            : {}),
        },
      });
      if (moved.count === 0) return;
      await tx.metaPage.updateMany({
        where: { connectionId: connection.id },
        data: { isSelected: false, tokenCipher: null, subscribedAt: null },
      });
      await tx.metaLeadEvent.updateMany({
        where: { companyId: connection.companyId, status: 'PENDING' },
        data: {
          status: 'IGNORED',
          ignoredReason: 'DISCONNECTED',
          processedAt: now,
        },
      });
      await tx.metaLeadForm.updateMany({
        where: { companyId: connection.companyId, backfillStatus: 'RUNNING' },
        data: { backfillStatus: 'CANCELLED', backfillFinishedAt: now },
      });
      await this.audit.record(tx, actor, [
        {
          action: 'metaconnection.disconnected',
          entityId: connection.id,
          before: { pageIds: selected.map((page) => page.id) },
          after: { reason },
        },
      ]);
    });
    this.logger.log(
      `[meta:disconnect] connection=${connection.id} reason=${reason}`,
    );
  }

  // --- fallback person ------------------------------------------------------------

  async setFallbackOwner(
    user: AuthUser,
    ownerId: string,
  ): Promise<MetaIntegrationState> {
    this.need();
    if (ownerId !== user.id && !hasPermission(user, LEADS, 'assign')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      await this.write(async (tx) => {
        const connection = await tx.metaConnection.findUnique({
          where: { companyId: user.companyId },
        });
        if (connection === null || connection.status === 'DISCONNECTED') {
          throw new ConflictException(MSG_NOT_CONNECTED);
        }
        await this.users.lockAssignee(
          tx,
          user,
          ownerId,
          [LEADS],
          'ownerId',
          MSG_ASSIGNEE_INVALID,
        );
        if (connection.fallbackOwnerId === ownerId) return;
        await tx.metaConnection.update({
          where: { id: connection.id },
          data: { fallbackOwnerId: ownerId },
        });
        await this.audit.record(tx, user, [
          {
            action: 'metaconnection.fallback_changed',
            entityId: connection.id,
            before: { fallbackOwnerId: connection.fallbackOwnerId },
            after: { fallbackOwnerId: ownerId },
          },
        ]);
      });
      return await this.buildState(user.companyId);
    } catch (error) {
      throw this.fail('setFallbackOwner', error, MSG_SAVE_FAILED);
    }
  }

  // --- pages ---------------------------------------------------------------------

  async updatePage(
    user: AuthUser,
    id: string,
    selected: boolean,
  ): Promise<MetaPageItem> {
    this.need();
    try {
      const page = await this.pageOf(user, id);
      const connection = await this.prisma.metaConnection.findUnique({
        where: { id: page.connectionId },
      });
      if (connection?.status !== 'CONNECTED') {
        throw new ConflictException(MSG_RECONNECT);
      }
      if (selected === page.isSelected) return await this.pageItem(user, id);
      if (selected) {
        const token = this.openPageToken(page);
        if (!page.available || token === null) {
          throw new ConflictException(MSG_PAGE_GONE);
        }
        try {
          await this.graph.subscribePage(page.metaPageId, token);
        } catch (error) {
          throw this.graphFailure(error);
        }
        await this.write(async (tx) => {
          await lockCompany(tx, `${user.companyId}:meta`);
          await tx.metaPage.update({
            where: { id },
            data: {
              isSelected: true,
              subscribedAt: new Date(),
              subscribeError: null,
            },
          });
          await this.audit.record(tx, user, [
            {
              action: 'metapage.selected',
              entityId: id,
              after: { metaPageId: page.metaPageId, name: page.name },
            },
          ]);
        });
        // Forms appear straight away; a failure here leaves the Page on.
        await this.loadForms(user.companyId, page, token).catch(
          (error: unknown) => {
            this.logger.warn(`[meta:forms] page=${id} ${this.codeOf(error)}`);
          },
        );
      } else {
        const token = this.openPageToken(page);
        if (token !== null) {
          try {
            await this.graph.unsubscribePage(page.metaPageId, token);
          } catch (error) {
            this.logger.warn(`[meta:pageOff] page=${id} ${this.codeOf(error)}`);
          }
        }
        await this.write(async (tx) => {
          await tx.metaPage.update({
            where: { id },
            data: { isSelected: false, subscribedAt: null },
          });
          await this.recordPageOff(tx, user, page, 'staff');
        });
      }
      this.logger.log(
        `[meta:page] actor=${user.id} page=${id} selected=${String(selected)}`,
      );
      return await this.pageItem(user, id);
    } catch (error) {
      if (hasCode(error, 'P2002')) {
        this.logger.warn(
          `[meta:page] unique conflict on ${p2002Targets(error).join(',') || 'unknown'}`,
        );
        throw new ConflictException(MSG_PAGE_TAKEN);
      }
      throw this.fail('updatePage', error, MSG_SAVE_FAILED);
    }
  }

  async refreshForms(user: AuthUser, id: string): Promise<MetaPageItem> {
    this.need();
    try {
      const page = await this.pageOf(user, id);
      if (!page.isSelected) throw new ConflictException(MSG_PAGE_OFF);
      const connection = await this.prisma.metaConnection.findUnique({
        where: { id: page.connectionId },
      });
      if (connection?.status !== 'CONNECTED') {
        throw new ConflictException(MSG_RECONNECT);
      }
      const token = this.openPageToken(page);
      if (token === null) throw new ConflictException(MSG_PAGE_GONE);
      try {
        await this.loadForms(user.companyId, page, token);
      } catch (error) {
        throw this.graphFailure(error);
      }
      return await this.pageItem(user, id);
    } catch (error) {
      throw this.fail('refreshForms', error, MSG_SAVE_FAILED);
    }
  }

  /** Reads the Page's forms from Facebook and keeps what staff already chose. */
  private async loadForms(
    companyId: string,
    page: MetaPage,
    token: string,
  ): Promise<void> {
    const records = await this.graph.forms(page.metaPageId, token);
    await this.write(async (tx) => {
      const stored = await tx.metaLeadForm.findMany({
        where: {
          companyId,
          metaFormId: { in: records.map((record) => record.id) },
        },
      });
      const byMeta = new Map(stored.map((form) => [form.metaFormId, form]));
      for (const record of records) {
        const questions = record.questions.slice(0, META_QUESTIONS_MAX);
        const row = byMeta.get(record.id);
        const common = {
          pageId: page.id,
          name: record.name,
          metaStatus: record.status,
          locale: record.locale,
          questions: questions as unknown as Prisma.InputJsonValue,
        };
        if (row === undefined) {
          await tx.metaLeadForm.create({
            data: {
              companyId,
              metaFormId: record.id,
              ...common,
              fieldMap: defaultFieldMap(questions),
            },
          });
        } else {
          await tx.metaLeadForm.update({
            where: { id: row.id },
            data: {
              ...common,
              fieldMap: mergeFieldMap(questions, readFieldMap(row.fieldMap)),
            },
          });
        }
      }
      await tx.metaPage.update({
        where: { id: page.id },
        data: { formsRefreshedAt: new Date() },
      });
    });
  }

  private async pageOf(user: AuthUser, id: string): Promise<MetaPage> {
    const page = await this.prisma.metaPage.findFirst({
      where: { id, companyId: user.companyId },
    });
    if (page === null) throw new NotFoundException(MSG_PAGE_NOT_FOUND);
    return page;
  }

  private async pageItem(user: AuthUser, id: string): Promise<MetaPageItem> {
    const page = await this.prisma.metaPage.findFirst({
      where: { id, companyId: user.companyId },
      include: { forms: { orderBy: [{ name: 'asc' }, { id: 'asc' }] } },
    });
    if (page === null) throw new NotFoundException(MSG_PAGE_NOT_FOUND);
    const lookups = await this.lookups(
      user.companyId,
      page.isSelected ? page.forms : [],
    );
    return this.toPageItem(page, lookups);
  }

  // --- forms ---------------------------------------------------------------------

  async updateForm(
    user: AuthUser,
    id: string,
    dto: UpdateMetaFormDto,
  ): Promise<MetaFormItem> {
    this.need();
    try {
      await this.write(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "MetaLeadForm"
          WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
          FOR UPDATE`;
        if (locked === undefined) {
          throw new NotFoundException(MSG_FORM_NOT_FOUND);
        }
        const form = await tx.metaLeadForm.findUniqueOrThrow({
          where: { id },
          include: { page: { include: { connection: true } } },
        });
        const holder = dto.holdingOwnerId ?? null;
        if (dto.enabled) {
          if (form.page.connection.status !== 'CONNECTED') {
            throw new ConflictException(MSG_RECONNECT);
          }
          if (!form.page.isSelected) throw new ConflictException(MSG_PAGE_OFF);
          if (holder === null) {
            throw fieldError('holdingOwnerId', MSG_NEEDS_HOLDER);
          }
        }
        if (holder !== null && holder !== form.holdingOwnerId) {
          if (holder !== user.id && !hasPermission(user, LEADS, 'assign')) {
            throw new ForbiddenException(FORBIDDEN_MESSAGE);
          }
          await this.users.lockAssignee(
            tx,
            user,
            holder,
            [LEADS],
            'holdingOwnerId',
            MSG_ASSIGNEE_INVALID,
          );
        }
        const sourceId = dto.sourceId ?? null;
        if (sourceId !== null) {
          const source = await this.sources.lockForUse(
            tx,
            user.companyId,
            sourceId,
          );
          if (!source?.isActive) throw fieldError('sourceId', MSG_BAD_SOURCE);
        }
        const questions = readQuestions(form.questions);
        const known = new Set(questions.map((q) => q.key));
        const sent = dto.fieldMap.map((item) => ({
          key: item.key,
          target: item.target,
        }));
        if (
          sent.some((item) => !known.has(item.key)) ||
          new Set(sent.map((item) => item.key)).size !== sent.length
        ) {
          throw fieldError('fieldMap', MSG_FORM_CHANGED);
        }
        const fieldMap = completeFieldMap(questions, sent);
        const problem = fieldMapProblem(fieldMap, dto.enabled);
        if (problem !== null) throw fieldError('fieldMap', problem);

        const before = this.auditFields(
          form.isEnabled,
          form.sourceId,
          form.holdingOwnerId,
          readFieldMap(form.fieldMap),
        );
        const after = this.auditFields(dto.enabled, sourceId, holder, fieldMap);
        await tx.metaLeadForm.update({
          where: { id },
          data: {
            isEnabled: dto.enabled,
            sourceId,
            holdingOwnerId: holder,
            fieldMap: fieldMap,
            updatedById: user.id,
            ...(dto.enabled && !form.isEnabled
              ? { enabledAt: new Date() }
              : {}),
          },
        });
        const diff = diffFields(AUDIT_FORM_FIELDS, before, after);
        if (diff !== null) {
          await this.audit.record(tx, user, [
            { action: 'metaform.updated', entityId: id, ...diff },
          ]);
        }
      });
      this.logger.log(`[meta:form] actor=${user.id} form=${id}`);
      return await this.formItem(user, id);
    } catch (error) {
      throw this.fail('updateForm', error, MSG_SAVE_FAILED);
    }
  }

  private auditFields(
    enabled: boolean,
    sourceId: string | null,
    holdingOwnerId: string | null,
    fieldMap: readonly MetaFieldMapItem[],
  ): Record<string, unknown> {
    return {
      enabled,
      sourceId,
      holdingOwnerId,
      fieldMap: fieldMap.map((item) => `${item.key}:${item.target}`),
    };
  }

  private async formItem(user: AuthUser, id: string): Promise<MetaFormItem> {
    const form = await this.prisma.metaLeadForm.findFirst({
      where: { id, companyId: user.companyId },
    });
    if (form === null) throw new NotFoundException(MSG_FORM_NOT_FOUND);
    const lookups = await this.lookups(user.companyId, [form]);
    return this.toFormItem(form, lookups);
  }

  // --- events ----------------------------------------------------------------------

  async listEvents(
    user: AuthUser,
    query: ListMetaEventsDto,
  ): Promise<Paginated<MetaEventItem>> {
    this.need();
    const statuses: MetaEventStatus[] | undefined =
      query.failedOnly === 'true' ? ['FAILED'] : query.statuses;
    const where: Prisma.MetaLeadEventWhereInput = {
      companyId: user.companyId,
      ...(statuses === undefined ? {} : { status: { in: statuses } }),
      ...(query.formIds === undefined ? {} : { formId: { in: query.formIds } }),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.metaLeadEvent.count({ where }),
        this.prisma.metaLeadEvent.findMany({
          where,
          orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: { form: { select: { id: true, name: true } } },
        }),
      ]);
      return {
        items: await this.toEventItems(user, rows),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('listEvents', error, MSG_LOAD_FAILED);
    }
  }

  async retryEvent(user: AuthUser, id: string): Promise<MetaEventItem> {
    this.need();
    try {
      await this.write(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "MetaLeadEvent"
          WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
          FOR UPDATE`;
        if (locked === undefined) {
          throw new NotFoundException(MSG_EVENT_NOT_FOUND);
        }
        const event = await tx.metaLeadEvent.findUniqueOrThrow({
          where: { id },
          include: { form: true },
        });
        const page = await tx.metaPage.findFirst({
          where: { companyId: user.companyId, metaPageId: event.metaPageId },
          select: { isSelected: true },
        });
        if (!this.retryable(event, event.form, page?.isSelected ?? false)) {
          throw new ConflictException(MSG_NOT_RETRYABLE);
        }
        await tx.metaLeadEvent.update({
          where: { id },
          data: {
            status: 'PENDING',
            ignoredReason: null,
            lastErrorCode: null,
            processedAt: null,
            attempts: 0,
            nextAttemptAt: new Date(),
            via: 'RETRY',
          },
        });
        await this.audit.record(tx, user, [
          {
            action: 'metaleadevent.retried',
            entityId: id,
            before: { fromStatus: event.status },
          },
        ]);
      });
      const row = await this.prisma.metaLeadEvent.findFirst({
        where: { id, companyId: user.companyId },
        include: { form: { select: { id: true, name: true } } },
      });
      if (row === null) throw new NotFoundException(MSG_EVENT_NOT_FOUND);
      const [item] = await this.toEventItems(user, [row]);
      if (item === undefined) throw new NotFoundException(MSG_EVENT_NOT_FOUND);
      return item;
    } catch (error) {
      throw this.fail('retryEvent', error, MSG_SAVE_FAILED);
    }
  }

  private retryable(
    event: Pick<MetaLeadEvent, 'status' | 'ignoredReason'>,
    form: Pick<MetaLeadForm, 'isEnabled'> | null,
    pageOn: boolean,
  ): boolean {
    if (event.status === 'FAILED') return true;
    if (event.status !== 'IGNORED') return false;
    if (
      event.ignoredReason === 'FORM_OFF' ||
      event.ignoredReason === 'PAGE_OFF'
    ) {
      return form?.isEnabled === true && pageOn;
    }
    return false;
  }

  private async toEventItems(
    user: AuthUser,
    rows: readonly (MetaLeadEvent & {
      form: { id: string; name: string } | null;
    })[],
  ): Promise<MetaEventItem[]> {
    const leadIds = rows
      .map((row) => row.leadId)
      .filter((id): id is string => id !== null);
    const pageIds = [...new Set(rows.map((row) => row.metaPageId))];
    const formIds = rows
      .map((row) => row.formId)
      .filter((id): id is string => id !== null);
    const [names, pages, forms] = await Promise.all([
      this.leads.visibleNames(user, leadIds),
      this.prisma.metaPage.findMany({
        where: { companyId: user.companyId, metaPageId: { in: pageIds } },
        select: { metaPageId: true, name: true, isSelected: true },
      }),
      this.prisma.metaLeadForm.findMany({
        where: { companyId: user.companyId, id: { in: formIds } },
        select: { id: true, isEnabled: true },
      }),
    ]);
    const pageByMeta = new Map(pages.map((page) => [page.metaPageId, page]));
    const formById = new Map(forms.map((form) => [form.id, form]));
    const mayRetry = hasPermission(user, INTEGRATIONS, 'configure');
    return rows.map((row) => {
      const page = pageByMeta.get(row.metaPageId);
      const visibleName =
        row.leadId === null ? undefined : names.get(row.leadId);
      return {
        id: row.id,
        receivedAt: row.receivedAt.toISOString(),
        via: row.via,
        status: row.status,
        ignoredReason: row.ignoredReason,
        errorText: errorWords(row.lastErrorCode),
        attempts: row.attempts,
        nextAttemptAt:
          row.status === 'PENDING' ? row.nextAttemptAt.toISOString() : null,
        form: row.form,
        pageName: page?.name ?? null,
        platform:
          row.platform === 'fb' || row.platform === 'ig' ? row.platform : null,
        isTest: row.isTest,
        lead:
          row.leadId !== null && visibleName !== undefined
            ? { id: row.leadId, name: visibleName }
            : null,
        leadHidden: row.leadId !== null && visibleName === undefined,
        canRetry:
          mayRetry &&
          this.retryable(
            row,
            row.formId === null ? null : (formById.get(row.formId) ?? null),
            page?.isSelected ?? false,
          ),
      };
    });
  }

  // --- helpers ---------------------------------------------------------------------

  /** The Page's access key opened, or null when there is none or it cannot be opened. */
  private openPageToken(
    page: Pick<MetaPage, 'id' | 'companyId' | 'tokenCipher'>,
  ): string | null {
    if (page.tokenCipher === null) return null;
    try {
      return openSecret(
        this.need().encryptionKey,
        page.tokenCipher,
        pageAad(page.companyId, page.id),
      );
    } catch {
      this.logger.error(`[meta:openSecret] failed page=${page.id}`);
      return null;
    }
  }

  private codeOf(error: unknown): string {
    return error instanceof MetaGraphError ? error.shortCode : 'ERROR';
  }

  private exchangeFailure(error: unknown): HttpException {
    if (
      error instanceof MetaGraphError &&
      error.kind !== 'TEMPORARY' &&
      error.kind !== 'RATE_LIMIT'
    ) {
      return fieldError('code', MSG_BAD_CODE);
    }
    return this.graphFailure(error);
  }

  /** A Graph failure for staff: 502 in plain words; anything else keeps its type. */
  private graphFailure(error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (error instanceof MetaGraphError) {
      this.logger.warn(`[meta:graph] ${error.shortCode} kind=${error.kind}`);
      return new BadGatewayException(MSG_NO_ANSWER);
    }
    return new InternalServerErrorException(MSG_SAVE_FAILED);
  }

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
    if (error instanceof MetaGraphError) return this.graphFailure(error);
    if (isDeadlock(error)) {
      return new ConflictException(
        'This was just changed by someone else. Reload and try again',
      );
    }
    this.logger.error(`[meta:${method}] ${describeSafeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
