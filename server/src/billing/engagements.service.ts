import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import type {
  EngagementChangeValues,
  EngagementValues,
} from '../audit/audit.types';
import { CatalogService } from '../catalog/catalog.service';
import {
  ClientServicesService,
  servicesKey,
  type ClientServiceInput,
} from '../client-services/client-services.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import { companyDay } from '../common/company-time';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import type { QuotationDealFacts } from '../deals/deals.types';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import type { FirstPaymentState } from '../online-payments/online-payments.types';
import { PrismaService } from '../prisma/prisma.service';
import { ProformasService } from '../proformas/proformas.service';
import type { FirstPaymentFacts } from '../proformas/proformas.types';
import { QuotationSourceService } from '../quotations/quotation-source.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { sameVersion } from '../sales-documents/if-match';
import { UsersService } from '../users/users.service';
import { BillingCyclesService } from './billing-cycles.service';
import { CycleGeneratorService } from './cycle-generator.service';
import { PaymentLedgerService } from './payment-ledger.service';
import type { OnboardClientDto } from './dto/onboard-client.dto';
import type { UpdateEngagementDto } from './dto/update-engagement.dto';
import {
  amountsFromSource,
  endDateProblem,
  firstPeriodOf,
  onboardingBlocker,
  paymentArrived,
  proformaJoins,
  sameList,
  startDateProblem,
  startDateRange,
} from './engagement-rules';
import {
  ENGAGEMENT_SELECT,
  fixed,
  toEngagementDetail,
  toSummary,
  type EngagementReader,
  type EngagementRow,
} from './engagement-views';
import type {
  DealEngagement,
  EngagementDetail,
  OnboardingStart,
} from './engagements.types';

const BILLING = PermissionModule.BILLING;
const DEALS = PermissionModule.DEALS;
const QUOTATIONS = PermissionModule.QUOTATIONS;
const PROFORMAS = PermissionModule.PROFORMAS;
const CONTACTS = PermissionModule.CONTACTS;
const CLIENT_SERVICES = PermissionModule.CLIENT_SERVICES;

const MSG_DEAL_NOT_FOUND = 'Deal not found';
const MSG_NOT_FOUND = 'Client setup not found';
const MSG_NO_QUOTATION = 'Accept a quotation on this deal first';
const MSG_ALREADY_SET_UP = 'This client is already set up';
const MSG_DEAL_CLOSED = 'This deal is closed';
const MSG_DEAL_ARCHIVED = 'This deal is archived';
const MSG_COMPANY_ARCHIVED = 'This company is archived';
const MSG_NOT_PENDING = 'This setup can no longer be changed here';
const MSG_PAYMENT_ARRIVED =
  'The first payment has arrived. Billing will record it';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_STALE = 'Someone changed this setup. Reload and try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_CHANGED =
  'This setup was just changed by someone else. Reload and try again';
const MSG_ASSIGNEE = 'Choose someone who works on client services';
const MSG_LOAD_FAILED = 'Failed to load the client setup';
const MSG_SAVE_FAILED = 'Failed to save the client setup';

/** A write time that is always after the stored one: `If-Match` compares it. */
function bump(previous: Date): Date {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

function toInputs(
  list: readonly {
    serviceId: string;
    frequency: ClientServiceInput['frequency'];
    assigneeId?: string | null | undefined;
  }[],
): ClientServiceInput[] {
  return list.map((item) => ({
    serviceId: item.serviceId,
    frequency: item.frequency,
    assigneeId: item.assigneeId ?? null,
  }));
}

function sortedIds(list: readonly ClientServiceInput[]): string[] {
  return list.map((item) => item.serviceId).sort();
}

function frequencyKeys(list: readonly ClientServiceInput[]): string[] {
  return list.map((item) => `${item.serviceId}:${item.frequency}`).sort();
}

function assigneeKeys(list: readonly ClientServiceInput[]): string[] {
  return list
    .flatMap((item) =>
      item.assigneeId === null ? [] : [`${item.serviceId}:${item.assigneeId}`],
    )
    .sort();
}

/** The day the first payment arrived, in the company's calendar, or null. */
function receivedOn(state: FirstPaymentState, timezone: string): string | null {
  if (state.paidAt !== null) return companyDay(state.paidAt, timezone);
  return state.paidByHandOn;
}

/**
 * Client setup (plan 21). An engagement has no owner of its own: it follows
 * its deal's owner, so every read filters on DEALS and BILLING scope through
 * the deal and every write locks the deal first. Lock order: deal, quotation
 * rows, the deal's proforma rows, the company, the engagement, the contacts.
 * No mail, file or Chromium call is made here.
 */
@Injectable()
export class EngagementsService {
  private readonly logger = new Logger(EngagementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly quotationSource: QuotationSourceService,
    private readonly proformas: ProformasService,
    private readonly contacts: ContactsService,
    private readonly catalog: CatalogService,
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly clientServices: ClientServicesService,
    private readonly ledger: PaymentLedgerService,
    private readonly billingCycles: BillingCyclesService,
    private readonly generator: CycleGeneratorService,
  ) {}

  // --- reads -----------------------------------------------------------------

  /** What the setup sheet shows; a reason instead of an error when it cannot start. */
  async start(user: AuthUser, dealId: string): Promise<OnboardingStart> {
    if (
      !hasPermission(user, BILLING, 'create') &&
      !hasPermission(user, BILLING, 'edit')
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const deal = await this.readableDeal(user, dealId);
      const timezone = user.company.timezone;
      const today = companyDay(new Date(), timezone);
      const [source, existing, account, contactsView, facts] =
        await Promise.all([
          this.quotationSource.forDeal(this.prisma, user.companyId, dealId),
          this.prisma.engagement.findFirst({
            where: { companyId: user.companyId, dealId },
            select: { id: true },
          }),
          this.accounts.setupFacts(this.prisma, user, deal.accountId),
          this.contacts.billingContactsOf(this.prisma, user, deal.accountId),
          this.proformas.firstPaymentFacts(
            this.prisma,
            user.companyId,
            dealId,
            { lock: false, received: true },
          ),
        ]);
      if (account === null) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
      const accepted = source.kind === 'ACCEPTED' ? source : null;
      const blocker = onboardingBlocker({
        alreadySetUp: existing !== null,
        dealArchived: deal.archived,
        stageType: deal.stageType,
        companyArchived: account.archived,
        hasAcceptedQuotation: accepted !== null,
        canViewContacts: hasPermission(user, CONTACTS, 'view'),
      });
      const amounts = accepted === null ? null : amountsFromSource(accepted);
      const suggestions =
        accepted === null
          ? []
          : await this.catalog.suggestServices(
              this.prisma,
              user.companyId,
              accepted.items,
            );
      const canSeeProformas =
        hasPermission(user, PROFORMAS, 'view') &&
        isInScope(user, PROFORMAS, deal.ownerId);
      const live = facts.live;
      const proforma =
        live === null
          ? null
          : {
              id: canSeeProformas ? live.id : null,
              number: live.number,
              state: await this.proformas.firstProformaState(
                user.companyId,
                live,
                today,
              ),
              total: fixed(live.total, live.currency),
              currency: live.currency,
              joins:
                accepted !== null &&
                amounts !== null &&
                proformaJoins(live, {
                  currency: accepted.currency,
                  amount: amounts.amount,
                }),
            };
      const received = facts.received;
      const details = account.details;
      return {
        blocker,
        deal: { id: deal.id, title: deal.title, ownerName: deal.ownerName },
        company: {
          id: deal.accountId,
          name: deal.accountName,
          trn: details?.trn ?? null,
          tradeLicenseNumber: details?.tradeLicenseNumber ?? null,
          phone: details?.phone ?? null,
          website: details?.website ?? null,
          addressLine1: details?.addressLine1 ?? null,
          addressLine2: details?.addressLine2 ?? null,
          city: details?.city ?? null,
          region: details?.region ?? null,
          postalCode: details?.postalCode ?? null,
          country: details?.country ?? null,
          canEdit: account.canEdit,
        },
        quotation:
          accepted === null || amounts === null
            ? null
            : {
                id: accepted.id,
                number: accepted.number,
                version: accepted.version,
                decidedAt: accepted.decidedAt,
                billingInterval: accepted.billingInterval,
                currency: accepted.currency,
                vatRate: amounts.vatRate.toFixed(2),
                netAmount: fixed(amounts.netAmount, accepted.currency),
                vatAmount: fixed(amounts.vatAmount, accepted.currency),
                total: fixed(amounts.amount, accepted.currency),
              },
        firstPayment: {
          proforma,
          received:
            received === null || !paymentArrived(received.state)
              ? null
              : { number: received.number, on: receivedOn(received, timezone) },
        },
        contacts: contactsView.contacts.map((contact) => ({
          id: contact.id,
          name: contact.name,
          email: contact.email,
          isPrimary: contact.isPrimary,
          isBillingContact: contact.isBillingContact,
          quotationRecipient:
            accepted?.sentToContactIds.includes(contact.id) ?? false,
        })),
        hiddenBillingContacts: contactsView.hiddenBilling,
        services: suggestions,
        defaultStartDate: today,
        startDateRange: startDateRange(today),
      };
    } catch (error) {
      throw this.fail('start', error, MSG_LOAD_FAILED);
    }
  }

  /** The deal's setup, and whether one can start (the deal card). */
  async forDeal(user: AuthUser, dealId: string): Promise<DealEngagement> {
    try {
      const deal = await this.readableDeal(user, dealId);
      const [row, source, account] = await Promise.all([
        this.prisma.engagement.findFirst({
          where: { companyId: user.companyId, dealId },
          select: {
            id: true,
            status: true,
            billingInterval: true,
            startDate: true,
            endDate: true,
            currency: true,
            amount: true,
            activatedAt: true,
            deal: { select: { id: true, title: true } },
          },
        }),
        this.quotationSource.forDeal(this.prisma, user.companyId, dealId),
        this.accounts.setupFacts(this.prisma, user, deal.accountId),
      ]);
      const blocker = onboardingBlocker({
        alreadySetUp: row !== null,
        dealArchived: deal.archived,
        stageType: deal.stageType,
        companyArchived: account?.archived ?? false,
        hasAcceptedQuotation: source.kind === 'ACCEPTED',
        canViewContacts: hasPermission(user, CONTACTS, 'view'),
      });
      return {
        engagement: row === null ? null : toSummary(row),
        canStart: hasPermission(user, BILLING, 'create') && blocker === null,
        blocker,
      };
    } catch (error) {
      throw this.fail('forDeal', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<EngagementDetail> {
    try {
      return await this.detail(user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The setups of one company the reader may see (deals in DEALS and BILLING
   * scope), newest first. The clients module has already checked that the
   * reader may see the company.
   */
  async forAccount(
    user: AuthUser,
    accountId: string,
  ): Promise<EngagementDetail[]> {
    try {
      if (
        !hasPermission(user, BILLING, 'view') ||
        !hasPermission(user, DEALS, 'view')
      ) {
        return [];
      }
      const rows = await this.prisma.engagement.findMany({
        where: { ...this.scopeWhere(user), accountId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: ENGAGEMENT_SELECT,
      });
      return await this.detailsOf(user, rows);
    } catch (error) {
      throw this.fail('forAccount', error, MSG_LOAD_FAILED);
    }
  }

  // --- create ----------------------------------------------------------------

  async create(
    user: AuthUser,
    dealId: string,
    dto: OnboardClientDto,
  ): Promise<EngagementDetail> {
    // Checks that need no lock run before the transaction.
    const startProblem = startDateProblem(
      dto.startDate,
      companyDay(new Date(), user.company.timezone),
    );
    if (startProblem !== null) throw fieldError('startDate', startProblem);
    try {
      const { id, activated } = await this.write((tx) =>
        this.createWithin(tx, user, dealId, dto),
      );
      this.logger.log(
        `[billing:create] actor=${user.id} deal=${dealId} engagement=${id} activated=${activated}`,
      );
      // A setup that money was waiting for is active now: its later periods are made.
      if (activated) this.generator.afterActivated(id);
      // Read after the commit: a long detail read must not hold the locks.
      return await this.detail(user, id);
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  private async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dealId: string,
    dto: OnboardClientDto,
  ): Promise<{ id: string; activated: boolean }> {
    const companyId = user.companyId;
    const deal: QuotationDealFacts = await this.deals.lockForQuotation(
      tx,
      user,
      dealId,
      BILLING,
    );
    if (deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
    if (deal.stageType === 'LOST') throw new ConflictException(MSG_DEAL_CLOSED);
    const source = await this.quotationSource.forDeal(tx, companyId, dealId);
    if (source.kind !== 'ACCEPTED') {
      throw new ConflictException(MSG_NO_QUOTATION);
    }
    const facts = await this.proformas.firstPaymentFacts(
      tx,
      companyId,
      dealId,
      {
        lock: true,
        received: false,
      },
    );
    const account = await this.accounts.lockForSetup(
      tx,
      companyId,
      deal.accountId,
    );
    if (account === null) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
    if (account.archived) throw new ConflictException(MSG_COMPANY_ARCHIVED);
    const existing = await tx.engagement.findFirst({
      where: { companyId, dealId },
      select: { id: true },
    });
    if (existing !== null) throw new ConflictException(MSG_ALREADY_SET_UP);

    const endDate = dto.endDate ?? null;
    const endProblem = endDateProblem(
      endDate,
      dto.startDate,
      source.billingInterval,
    );
    if (endProblem !== null) throw fieldError('endDate', endProblem);

    const services = toInputs(dto.services);
    await this.catalog.lockForClient(
      tx,
      companyId,
      services.map((item) => item.serviceId),
      [],
    );
    await this.lockAssignees(
      tx,
      user,
      services.flatMap((item) =>
        item.assigneeId === null ? [] : [item.assigneeId],
      ),
    );

    const amounts = amountsFromSource(source);
    const period = firstPeriodOf(dto.startDate, source.billingInterval);
    const engagement = await tx.engagement.create({
      data: {
        companyId,
        accountId: deal.accountId,
        dealId,
        quotationId: source.id,
        billingInterval: source.billingInterval,
        startDate: toDate(dto.startDate),
        endDate: endDate === null ? null : toDate(endDate),
        currency: source.currency,
        vatRate: amounts.vatRate,
        netAmount: amounts.netAmount,
        vatAmount: amounts.vatAmount,
        amount: amounts.amount,
        createdById: user.id,
      },
      select: { id: true },
    });
    const cycle = await tx.billingCycle.create({
      data: {
        companyId,
        engagementId: engagement.id,
        sequence: 1,
        periodStart: toDate(period.periodStart),
        periodEnd: period.periodEnd === null ? null : toDate(period.periodEnd),
        dueDate: toDate(period.dueDate),
        currency: source.currency,
        netAmount: amounts.netAmount,
        vatAmount: amounts.vatAmount,
        amount: amounts.amount,
      },
      select: { id: true },
    });
    await this.clientServices.replaceWithin(tx, {
      companyId,
      engagementId: engagement.id,
      accountId: deal.accountId,
      startDate: dto.startDate,
      endDate,
      services,
    });
    const proformaId = proformaJoins(facts.live, {
      currency: source.currency,
      amount: amounts.amount,
    })
      ? await this.proformas.linkFirstToCycleWithin(
          tx,
          companyId,
          dealId,
          cycle.id,
          { currency: source.currency, total: amounts.amount },
        )
      : null;
    const ticks = await this.contacts.setBillingContactsWithin(
      tx,
      user,
      deal.accountId,
      dto.billingContactIds,
    );
    const after: EngagementValues = {
      dealId,
      quotationId: source.id,
      billingInterval: source.billingInterval,
      startDate: dto.startDate,
      endDate,
      currency: source.currency,
      amount: amounts.amount.toFixed(2),
      serviceIds: sortedIds(services),
      billingContactIds: ticks.after,
      proformaId,
    };
    await this.audit.record(tx, user, [
      { action: 'engagement.created', entityId: engagement.id, after },
    ]);
    // Money recorded before the setup lands on the first period now, and makes
    // the client active in this same transaction (plan 22, 5.3).
    const attached = await this.ledger.attachWaitingWithin(
      tx,
      { companyId, id: user.id },
      dealId,
      cycle.id,
    );
    const activated =
      attached > 0 &&
      (await tx.engagement.count({
        where: { id: engagement.id, companyId, status: 'ACTIVE' },
      })) === 1;
    return { id: engagement.id, activated };
  }

  // --- change ----------------------------------------------------------------

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateEngagementDto,
    ifMatch: string | undefined,
  ): Promise<EngagementDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    if (
      dto.startDate === undefined &&
      dto.endDate === undefined &&
      (dto.billingContactIds ?? undefined) === undefined &&
      (dto.services ?? undefined) === undefined
    ) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const result = await this.write((tx) =>
        this.updateWithin(tx, user, id, dto, ifMatch),
      );
      if (result.changes.length > 0) {
        this.logger.log(
          `[billing:update] actor=${user.id} engagement=${id} changes=${result.changes.join(',')}`,
        );
      }
      return await this.detail(user, id);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  private async updateWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    dto: UpdateEngagementDto,
    ifMatch: string,
  ): Promise<{ changes: string[] }> {
    const companyId = user.companyId;
    const today = companyDay(new Date(), user.company.timezone);
    const { row, facts } = await this.lockForChange(tx, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_STALE);
    }
    if (row.status !== 'PENDING') throw new ConflictException(MSG_NOT_PENDING);
    const arrived = paymentArrived(facts.received?.state ?? 'NONE');

    const beforeStart = dateOnly(row.startDate);
    const beforeEnd = row.endDate === null ? null : dateOnly(row.endDate);
    const start = dto.startDate ?? beforeStart;
    const end = dto.endDate === undefined ? beforeEnd : dto.endDate;
    const startChanged = start !== beforeStart;
    const endChanged = end !== beforeEnd;
    if ((startChanged || endChanged) && arrived) {
      throw new ConflictException(MSG_PAYMENT_ARRIVED);
    }
    if (startChanged) {
      const problem = startDateProblem(start, today);
      if (problem !== null) throw fieldError('startDate', problem);
    }
    if (startChanged || endChanged) {
      const problem = endDateProblem(end, start, row.billingInterval);
      if (problem !== null) throw fieldError('endDate', problem);
    }

    const changes: string[] = [];
    const before: Partial<EngagementChangeValues> = {};
    const after: Partial<EngagementChangeValues> = {};
    const cycle = row.cycles[0];
    if (cycle === undefined) {
      throw new Error('Engagement without a first period');
    }

    const wantedServices =
      dto.services === undefined || dto.services === null
        ? null
        : toInputs(dto.services);
    if (wantedServices !== null) {
      const current = await this.clientServices.currentWithin(
        tx,
        companyId,
        id,
      );
      await this.catalog.lockForClient(
        tx,
        companyId,
        wantedServices.map((item) => item.serviceId),
        current.map((item) => item.serviceId),
      );
      const keptAssignee = new Map(
        current.map((item) => [item.serviceId, item.assigneeId]),
      );
      await this.lockAssignees(
        tx,
        user,
        wantedServices.flatMap((item) =>
          item.assigneeId === null ||
          keptAssignee.get(item.serviceId) === item.assigneeId
            ? []
            : [item.assigneeId],
        ),
        // Taking someone off a service is an assignment change too.
        wantedServices.some(
          (item) =>
            item.assigneeId === null &&
            (keptAssignee.get(item.serviceId) ?? null) !== null,
        ),
      );
    }

    if (startChanged || endChanged) {
      if (startChanged) {
        const period = firstPeriodOf(start, row.billingInterval);
        await tx.billingCycle.updateMany({
          where: { id: cycle.id, companyId, engagementId: id },
          data: {
            periodStart: toDate(period.periodStart),
            periodEnd:
              period.periodEnd === null ? null : toDate(period.periodEnd),
            dueDate: toDate(period.dueDate),
          },
        });
        before.startDate = beforeStart;
        after.startDate = start;
        changes.push('startDate');
      }
      if (endChanged) {
        before.endDate = beforeEnd;
        after.endDate = end;
        changes.push('endDate');
      }
      await this.clientServices.moveDatesWithin(tx, companyId, id, {
        startDate: start,
        endDate: end,
      });
    }

    if (wantedServices !== null) {
      const change = await this.clientServices.replaceWithin(tx, {
        companyId,
        engagementId: id,
        accountId: row.accountId,
        startDate: start,
        endDate: end,
        services: wantedServices,
      });
      if (servicesKey(change.before) !== servicesKey(change.after)) {
        before.serviceIds = sortedIds(change.before);
        after.serviceIds = sortedIds(change.after);
        before.serviceFrequencies = frequencyKeys(change.before);
        after.serviceFrequencies = frequencyKeys(change.after);
        before.assigneeIds = assigneeKeys(change.before);
        after.assigneeIds = assigneeKeys(change.after);
        changes.push('services');
      }
    }

    if (dto.billingContactIds !== undefined && dto.billingContactIds !== null) {
      const ticks = await this.contacts.setBillingContactsWithin(
        tx,
        user,
        row.accountId,
        dto.billingContactIds,
      );
      if (!sameList(ticks.before, ticks.after)) {
        before.billingContactIds = ticks.before;
        after.billingContactIds = ticks.after;
        changes.push('billingContacts');
      }
    }

    if (changes.length === 0) return { changes };
    await tx.engagement.updateMany({
      where: { id, companyId },
      data: {
        updatedAt: bump(row.updatedAt),
        ...(startChanged ? { startDate: toDate(start) } : {}),
        ...(endChanged ? { endDate: end === null ? null : toDate(end) } : {}),
      },
    });
    await this.audit.record(tx, user, [
      { action: 'engagement.updated', entityId: id, before, after },
    ]);
    return { changes };
  }

  // --- cancel ----------------------------------------------------------------

  async cancel(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<{ id: string }> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    try {
      const dealId = await this.write((tx) =>
        this.cancelWithin(tx, user, id, ifMatch),
      );
      this.logger.log(
        `[billing:cancel] actor=${user.id} deal=${dealId} engagement=${id}`,
      );
      return { id };
    } catch (error) {
      throw this.fail('cancel', error, MSG_SAVE_FAILED);
    }
  }

  private async cancelWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    ifMatch: string,
  ): Promise<string> {
    const companyId = user.companyId;
    const { row, facts } = await this.lockForChange(tx, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_STALE);
    }
    if (row.status !== 'PENDING') throw new ConflictException(MSG_NOT_PENDING);
    if (paymentArrived(facts.received?.state ?? 'NONE')) {
      throw new ConflictException(MSG_PAYMENT_ARRIVED);
    }
    const cycle = row.cycles[0];
    const [current, view] = await Promise.all([
      this.clientServices.currentWithin(tx, companyId, id),
      this.contacts.billingContactsOf(tx, user, row.accountId),
    ]);
    const before: EngagementValues = {
      dealId: row.deal.id,
      quotationId: row.quotation.id,
      billingInterval: row.billingInterval,
      startDate: dateOnly(row.startDate),
      endDate: row.endDate === null ? null : dateOnly(row.endDate),
      currency: row.currency,
      amount: row.amount.toFixed(2),
      serviceIds: sortedIds(current),
      billingContactIds: view.contacts
        .filter((contact) => contact.isBillingContact)
        .map((contact) => contact.id)
        .sort(),
      proformaId:
        cycle !== undefined &&
        facts.live !== null &&
        facts.live.billingCycleId === cycle.id
          ? facts.live.id
          : null,
    };
    // The period and the services go with it; a joined proforma's link is set to null.
    const removed = await tx.engagement.deleteMany({
      where: { id, companyId },
    });
    if (removed.count !== 1) throw new ConflictException(MSG_CHANGED);
    await this.audit.record(tx, user, [
      { action: 'engagement.deleted', entityId: id, before },
    ]);
    return row.deal.id;
  }

  // --- helpers ---------------------------------------------------------------

  /**
   * Who does a service (plan 24, 4.1): needs CLIENT_SERVICES assign, and each
   * person must be active, in the assigner's scope and in a role that can view
   * and edit client services. 400 on `services` otherwise, one message.
   */
  private async lockAssignees(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ids: readonly string[],
    clearing = false,
  ): Promise<void> {
    const unique = [...new Set(ids)].sort();
    if (unique.length === 0 && !clearing) return;
    if (!hasPermission(user, CLIENT_SERVICES, 'assign')) {
      throw fieldError('services', MSG_ASSIGNEE);
    }
    for (const id of unique) {
      await this.users.lockAssignee(
        tx,
        user,
        id,
        [CLIENT_SERVICES],
        'services',
        MSG_ASSIGNEE,
      );
    }
  }

  /** The deal, when the reader may open it under DEALS and its owner is in their BILLING scope. */
  private async readableDeal(
    user: AuthUser,
    dealId: string,
  ): Promise<QuotationDealFacts> {
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_DEAL_NOT_FOUND);
    }
    const deal = await this.deals.quotationDealRead(user, dealId, BILLING);
    if (deal === null || !isInScope(user, DEALS, deal.ownerId)) {
      throw new NotFoundException(MSG_DEAL_NOT_FOUND);
    }
    return deal;
  }

  /** Company, then the deal's owner in DEALS and BILLING scope. */
  private scopeWhere(user: AuthUser): Prisma.EngagementWhereInput {
    return {
      companyId: user.companyId,
      deal: {
        is: {
          AND: [
            ownerScope(user, DEALS, 'ownerId'),
            ownerScope(user, BILLING, 'ownerId'),
          ],
        },
      },
    };
  }

  /**
   * The locks of a change or a cancel, in order: the deal, its proforma rows,
   * the engagement. 404 with the setup's own message when any is out of scope.
   */
  private async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<{
    row: EngagementRow & { accountId: string };
    facts: FirstPaymentFacts;
  }> {
    const companyId = user.companyId;
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_NOT_FOUND);
    }
    const probe = await tx.engagement.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { dealId: true },
    });
    if (probe === null) throw new NotFoundException(MSG_NOT_FOUND);
    try {
      await this.deals.lockForQuotation(tx, user, probe.dealId, BILLING);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException(MSG_NOT_FOUND);
      }
      throw error;
    }
    const facts = await this.proformas.firstPaymentFacts(
      tx,
      companyId,
      probe.dealId,
      { lock: true, received: true },
    );
    await tx.$queryRaw`
      SELECT "id" FROM "Engagement"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    return { row: await this.loadForChange(tx, companyId, id), facts };
  }

  private async loadForChange(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<EngagementRow & { accountId: string }> {
    const row = await tx.engagement.findFirst({
      where: { id, companyId },
      select: { ...ENGAGEMENT_SELECT, accountId: true },
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private readerOf(user: AuthUser, dealOwnerId: string): EngagementReader {
    return {
      canViewQuotation:
        hasPermission(user, QUOTATIONS, 'view') &&
        isInScope(user, QUOTATIONS, dealOwnerId),
      canEdit: hasPermission(user, BILLING, 'edit'),
      canDelete: hasPermission(user, BILLING, 'delete'),
    };
  }

  private async detail(user: AuthUser, id: string): Promise<EngagementDetail> {
    if (!hasPermission(user, DEALS, 'view')) {
      throw new NotFoundException(MSG_NOT_FOUND);
    }
    const row = await this.prisma.engagement.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: ENGAGEMENT_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    const [detail] = await this.detailsOf(user, [row]);
    if (detail === undefined) throw new NotFoundException(MSG_NOT_FOUND);
    return detail;
  }

  /** Details of several rows with one read of each kind (contacts once per company). */
  private async detailsOf(
    user: AuthUser,
    rows: readonly EngagementRow[],
  ): Promise<EngagementDetail[]> {
    if (rows.length === 0) return [];
    const companyId = user.companyId;
    const timezone = user.company.timezone;
    const cycleIds = rows.flatMap((row) =>
      row.cycles[0] === undefined ? [] : [row.cycles[0].id],
    );
    const accountIds = [...new Set(rows.map((row) => row.deal.account.id))];
    const [services, cycleProformas, contactViews, facts, allCycles] =
      await Promise.all([
        this.clientServices.listFor(
          this.prisma,
          companyId,
          rows.map((row) => row.id),
        ),
        this.proformas.cycleProformas(user, cycleIds),
        Promise.all(
          accountIds.map(
            async (accountId) =>
              [
                accountId,
                await this.contacts.billingContactsOf(
                  this.prisma,
                  user,
                  accountId,
                ),
              ] as const,
          ),
        ),
        Promise.all(
          rows.map((row) =>
            this.proformas.firstPaymentFacts(
              this.prisma,
              companyId,
              row.deal.id,
              { lock: false, received: true },
            ),
          ),
        ),
        // The newest periods of each setup (plan 22, 4.3).
        this.billingCycles.forEngagements(
          user,
          rows.map((row) => row.id),
          12,
        ),
      ]);
    const contactsByAccount = new Map(contactViews);
    return rows.map((row, index) => {
      const cycle = row.cycles[0];
      const fact = facts[index];
      const received = fact?.received ?? null;
      const live = fact?.live ?? null;
      const joined =
        cycle === undefined ? undefined : cycleProformas.get(cycle.id);
      const differs =
        live !== null &&
        cycle !== undefined &&
        live.billingCycleId === null &&
        !proformaJoins(live, { currency: row.currency, amount: cycle.amount })
          ? { number: live.number }
          : null;
      return toEngagementDetail({
        row,
        services: services.get(row.id) ?? [],
        contacts: contactsByAccount.get(row.deal.account.id) ?? {
          contacts: [],
          hiddenBilling: 0,
        },
        proforma: joined ?? null,
        received: {
          arrived: received !== null && paymentArrived(received.state),
          on: received === null ? null : receivedOn(received, timezone),
        },
        differs,
        cycles: allCycles.get(row.id) ?? [],
        reader: this.readerOf(user, row.deal.ownerId),
      });
    });
  }

  /** One transaction; once more after a deadlock, then the caller maps it to 409. */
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
    if (hasCode(error, 'P2002')) {
      this.logger.warn(
        `[billing:${method}] unique conflict on ${p2002Targets(error).join(',') || 'unknown'}`,
      );
      return new ConflictException(MSG_ALREADY_SET_UP);
    }
    if (hasCode(error, 'P2003') || isDeadlock(error)) {
      this.logger.warn(`[billing:${method}] ${describeError(error)}`);
      return new ConflictException(MSG_BUSY);
    }
    this.logger.error(`[billing:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
