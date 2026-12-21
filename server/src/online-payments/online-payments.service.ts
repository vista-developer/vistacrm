import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { CLIENT_URL } from '../auth/auth.tokens';
import {
  DEFAULT_TX_OPTIONS,
  ONLINE_PAYMENT_RESUME_MIN_MS,
  ONLINE_PAYMENT_SESSION_MS,
  ONLINE_PAYMENT_STALE_MS,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { canPayOnline, toMinorUnits } from './minor-units';
import type { GatewayMode, PaymentRow, Subject } from './online-payments.types';
import {
  GatewayError,
  GatewaySignatureError,
  PAYMENT_GATEWAY,
  type GatewaySession,
  type PaymentGateway,
} from './payment-gateway';
import { PaymentSubjectRegistry } from './payment-subject.registry';
import { counts } from './payment-views';
import {
  claimedPaymentId,
  ownsSession,
  settlePayment,
  type SettleTrigger,
} from './settle-payment';

const MSG_PROCESSING = 'Your payment is being confirmed';
const MSG_UNAVAILABLE = 'Online payment is not available. Contact us';
const MSG_GATEWAY =
  'The payment page could not be opened. Try again in a minute';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_NOT_FOUND = 'This link is not valid. Ask for a new one';
const MSG_BAD_REQUEST = 'Invalid request';
const MSG_FAILED = 'Failed to record the payment';

export const PAYMENT_ROW = {
  id: true,
  companyId: true,
  quotationId: true,
  status: true,
  livemode: true,
  amount: true,
  currency: true,
  expiresAt: true,
  providerSessionId: true,
  providerPaymentId: true,
  receivedAmount: true,
  receivedCurrency: true,
  paidAt: true,
  issue: true,
  createdAt: true,
} satisfies Prisma.OnlinePaymentSelect;

type Reserved = {
  row: PaymentRow;
  label: string;
  returnPath: string;
};

/** How saving a new session ended (plan 19b, 5.7, step 3). */
type Saved =
  | { kind: 'SAVED' }
  /** Another request saved a different session first: ours is closed, theirs is used. */
  | { kind: 'THEIRS'; row: PaymentRow }
  /** The row was settled or failed meanwhile: go round again. */
  | { kind: 'RETRY' }
  /** Payment was switched off or the link ended meanwhile. */
  | { kind: 'UNAVAILABLE' };

/**
 * Online payments (plan 19b, 5.7). Knows a payable thing only as a `Subject`
 * and locks it through the registry; knows the provider only through the
 * `PaymentGateway` port. No provider call, no email and no file happens inside
 * a transaction. Logs carry payment ids and reason codes, never a URL, a
 * body or a key.
 */
@Injectable()
export class OnlinePaymentsService implements OnModuleInit {
  private readonly logger = new Logger(OnlinePaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: PaymentSubjectRegistry,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(CLIENT_URL) private readonly clientUrl: string,
  ) {}

  onModuleInit(): void {
    this.logger.log(
      `[online-payments:init] online payment: ${this.gateway.mode.toLowerCase()}`,
    );
  }

  get mode(): GatewayMode {
    return this.gateway.mode;
  }

  /** The total can be paid online with the gateway as it is now. */
  canPay(amount: Prisma.Decimal, currency: string): boolean {
    return this.gateway.mode !== 'OFF' && canPayOnline(amount, currency);
  }

  /**
   * Relation filters for list queries (plan 20, 5.7): which payments count as
   * paid, or as being confirmed, under the current gateway. A test payment
   * does not count once the gateway is live. One place for the rule.
   */
  paidWhere(): Prisma.OnlinePaymentWhereInput {
    return {
      status: 'PAID',
      ...(this.gateway.mode === 'LIVE' ? { livemode: true } : {}),
    };
  }

  processingWhere(): Prisma.OnlinePaymentWhereInput {
    return {
      status: 'PROCESSING',
      ...(this.gateway.mode === 'LIVE' ? { livemode: true } : {}),
    };
  }

  // --- reads for the staff and the client views --------------------------------------

  /** Every attempt of each subject, newest first. One query for any number of subjects. */
  async rowsFor(
    companyId: string,
    subjectIds: readonly string[],
  ): Promise<Map<string, PaymentRow[]>> {
    const out = new Map<string, PaymentRow[]>();
    if (subjectIds.length === 0) return out;
    const rows = await this.prisma.onlinePayment.findMany({
      where: { companyId, quotationId: { in: [...subjectIds] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: PAYMENT_ROW,
    });
    for (const row of rows) {
      const list = out.get(row.quotationId) ?? [];
      list.push(row);
      out.set(row.quotationId, list);
    }
    return out;
  }

  // --- start ---------------------------------------------------------------------------

  /**
   * The Stripe page for a subject's payment. Reuses an open checkout, settles
   * a finished one and makes a new one only after the old one is closed. The
   * request carries nothing: the amount is read under the lock.
   */
  async start(companyId: string, subject: Subject): Promise<{ url: string }> {
    if (this.gateway.mode === 'OFF') {
      throw new ConflictException(MSG_UNAVAILABLE);
    }
    try {
      // Twice at most: the second pass follows a checkout that was just settled.
      for (let pass = 0; pass < 2; pass += 1) {
        const reserved = await this.reserve(companyId, subject);
        const url = await this.proceed(reserved, new Date());
        if (url !== null) return { url };
      }
      throw new ConflictException(MSG_BUSY);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isDeadlock(error)) throw new ConflictException(MSG_BUSY);
      this.logger.error(`[online-payments:start] ${describeError(error)}`);
      throw new InternalServerErrorException(MSG_FAILED);
    }
  }

  /** Locks, decides, and makes the row of the checkout. One retry after a deadlock. */
  private async reserve(
    companyId: string,
    subject: Subject,
  ): Promise<Reserved> {
    const live = this.gateway.mode === 'LIVE';
    const run = (): Promise<Reserved> =>
      this.prisma.$transaction(async (tx) => {
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, companyId, subject.id);
        if (locked === null) throw new NotFoundException(MSG_NOT_FOUND);
        await this.lockRows(tx, companyId, subject);
        const rows = await tx.onlinePayment.findMany({
          where: { companyId, quotationId: subject.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: PAYMENT_ROW,
        });
        if (
          rows.some(
            (row) => row.status === 'PAID' && counts(row, this.gateway.mode),
          )
        ) {
          throw new ConflictException(locked.paidMessage);
        }
        if (
          rows.some(
            (row) => row.status === 'PROCESSING' && row.livemode === live,
          )
        ) {
          throw new ConflictException(MSG_PROCESSING);
        }
        if (!locked.payable || !canPayOnline(locked.amount, locked.currency)) {
          throw new ConflictException(MSG_UNAVAILABLE);
        }
        const open = rows.find(
          (row) => row.status === 'OPEN' && row.livemode === live,
        );
        if (open !== undefined) {
          return {
            row: open,
            label: locked.label,
            returnPath: locked.returnPath,
          };
        }
        const created = await tx.onlinePayment.create({
          data: {
            companyId,
            quotationId: subject.id,
            livemode: live,
            amount: locked.amount,
            currency: locked.currency,
            expiresAt: new Date(Date.now() + ONLINE_PAYMENT_SESSION_MS),
          },
          select: PAYMENT_ROW,
        });
        return {
          row: created,
          label: locked.label,
          returnPath: locked.returnPath,
        };
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  /** The page's address, or null when the old checkout ended and was settled (go round again). */
  private async proceed(reserved: Reserved, now: Date): Promise<string | null> {
    const { row } = reserved;
    if (row.providerSessionId === null) {
      if (now.getTime() - row.createdAt.getTime() > ONLINE_PAYMENT_STALE_MS) {
        // A crash between the two steps. A create still in flight cannot save
        // its session any more: saving needs the row to be OPEN.
        await this.failUnstarted(row.id);
        return null;
      }
      return this.openSession(reserved);
    }
    const session = await this.fetchOrGone(
      row,
      row.providerSessionId,
      'retrieve',
    );
    if (session === 'GONE') {
      await this.expireGone(row.id, now);
      return null;
    }
    return this.useOrSettle(row, session, now);
  }

  private async openSession(reserved: Reserved): Promise<string | null> {
    const { row, label, returnPath } = reserved;
    const minor = toMinorUnits(row.amount, row.currency);
    if (minor === null) throw new ConflictException(MSG_UNAVAILABLE);
    let session: GatewaySession;
    try {
      session = await this.gateway.createSession({
        paymentId: row.id,
        amountMinor: minor,
        currency: row.currency,
        label,
        expiresAt: row.expiresAt,
        successUrl: `${this.clientUrl}${returnPath}?result=done`,
        cancelUrl: `${this.clientUrl}${returnPath}?result=cancelled`,
      });
    } catch (error) {
      throw await this.createFailure(row.id, error);
    }
    const saved = await this.saveSession(row, session.id);
    switch (saved.kind) {
      case 'SAVED':
        return this.useOrSettle(
          { ...row, providerSessionId: session.id },
          session,
          new Date(),
        );
      case 'THEIRS': {
        await this.closeQuietly(row.id, session.id);
        const theirs = await this.fetchOrGone(
          saved.row,
          saved.row.providerSessionId ?? '',
          'retrieve',
        );
        if (theirs === 'GONE') throw new BadGatewayException(MSG_GATEWAY);
        return this.useOrSettle(saved.row, theirs, new Date());
      }
      case 'RETRY':
        await this.closeQuietly(row.id, session.id);
        return null;
      case 'UNAVAILABLE':
        await this.closeQuietly(row.id, session.id);
        // The same key would replay this closed session; a later start needs a new row.
        await this.failUnstarted(row.id);
        throw new ConflictException(MSG_UNAVAILABLE);
      default: {
        const unreachable: never = saved;
        return unreachable;
      }
    }
  }

  /**
   * Stores the session id under the subject's locks, and only while the row is
   * still OPEN and the subject is still payable: so switching payment off,
   * turning off or replacing the link, or settling the row while a checkout is
   * being made never leaves a payable page. Nothing is committed otherwise.
   */
  private async saveSession(
    row: PaymentRow,
    sessionId: string,
  ): Promise<Saved> {
    const subject: Subject = { kind: 'QUOTATION', id: row.quotationId };
    const run = (): Promise<Saved> =>
      this.prisma.$transaction(async (tx) => {
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, row.companyId, subject.id);
        await this.lockRows(tx, row.companyId, subject);
        const current = await tx.onlinePayment.findUnique({
          where: { id: row.id },
          select: PAYMENT_ROW,
        });
        if (current === null || current.status !== 'OPEN') {
          return { kind: 'RETRY' };
        }
        if (
          locked === null ||
          !locked.payable ||
          !canPayOnline(locked.amount, locked.currency)
        ) {
          return { kind: 'UNAVAILABLE' };
        }
        if (current.providerSessionId === sessionId) return { kind: 'SAVED' };
        if (current.providerSessionId !== null) {
          return { kind: 'THEIRS', row: current };
        }
        await tx.onlinePayment.update({
          where: { id: row.id },
          data: { providerSessionId: sessionId },
          select: { id: true },
        });
        return { kind: 'SAVED' };
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  /** An open checkout with time left gives its address; anything else is settled. */
  private async useOrSettle(
    row: PaymentRow,
    session: GatewaySession,
    now: Date,
  ): Promise<string | null> {
    if (session.status === 'OPEN' && session.url !== null) {
      const endsAt = (session.expiresAt ?? row.expiresAt).getTime();
      if (endsAt - now.getTime() > ONLINE_PAYMENT_RESUME_MIN_MS) {
        return session.url;
      }
      // About to end: close it so the client is never sent to a dying page.
      const closed = await this.closeAndRead(row, session.id);
      await this.applySession(row.id, closed, 'SESSION');
      return null;
    }
    await this.applySession(row.id, session, 'SESSION');
    return null;
  }

  /** The session, or GONE when the provider has no such session. Other failures are a 502. */
  private async fetchOrGone(
    row: PaymentRow,
    sessionId: string,
    step: string,
  ): Promise<GatewaySession | 'GONE'> {
    try {
      return await this.gateway.retrieveSession(sessionId);
    } catch (error) {
      if (error instanceof GatewayError && error.kind === 'GONE') {
        // A session we stored that the provider does not know: only an
        // attempt past its time may end on that (see expireGone).
        if (row.expiresAt.getTime() <= Date.now()) return 'GONE';
      }
      this.logger.error(
        `[online-payments:${step}] payment=${row.id} ${this.codes(error)}`,
      );
      throw this.failure(error);
    }
  }

  /** Under the row lock and only from OPEN: an attempt whose session is gone and whose time has passed. */
  private async expireGone(paymentId: string, now: Date): Promise<void> {
    const run = (): Promise<void> =>
      this.prisma.$transaction(async (tx) => {
        const head = await tx.onlinePayment.findUnique({
          where: { id: paymentId },
          select: { companyId: true, quotationId: true },
        });
        if (head === null) return;
        const subject: Subject = { kind: 'QUOTATION', id: head.quotationId };
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, head.companyId, subject.id);
        if (locked === null) return;
        await this.lockRows(tx, head.companyId, subject);
        const changed = await tx.onlinePayment.updateMany({
          where: {
            id: paymentId,
            status: 'OPEN',
            expiresAt: { lte: now },
          },
          data: { status: 'EXPIRED', checkedAt: now },
        });
        if (changed.count > 0) {
          this.logger.warn(
            `[online-payments:expire] payment=${paymentId} session gone`,
          );
        }
      }, DEFAULT_TX_OPTIONS);
    try {
      await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      await run();
    }
  }

  /** Expire; when that is refused the session is not open any more, so read it. */
  private async closeAndRead(
    row: PaymentRow,
    sessionId: string,
  ): Promise<GatewaySession> {
    try {
      return await this.gateway.expireSession(sessionId);
    } catch {
      const read = await this.fetchOrGone(row, sessionId, 'retrieve');
      if (read === 'GONE') throw new BadGatewayException(MSG_GATEWAY);
      return read;
    }
  }

  /** Best effort: a failure is logged by ids and the session ends by itself within the hour. */
  private async closeQuietly(
    paymentId: string,
    sessionId: string,
  ): Promise<void> {
    try {
      await this.gateway.expireSession(sessionId);
    } catch (error) {
      this.logger.warn(
        `[online-payments:close] payment=${paymentId} session=${sessionId} ${this.codes(error)}`,
      );
    }
  }

  private async failUnstarted(paymentId: string): Promise<void> {
    await this.prisma.onlinePayment.updateMany({
      where: { id: paymentId, status: 'OPEN', providerSessionId: null },
      data: { status: 'FAILED' },
    });
    this.logger.warn(`[online-payments:start] payment=${paymentId} stale`);
  }

  /**
   * A failed create. Only a definite refusal ends the row FAILED. When the
   * outcome is unknown the row stays OPEN: the next click asks again with the
   * same key, and the stale rule clears it if nobody does. A parallel call on
   * the same key is not a failure at all.
   */
  private async createFailure(
    paymentId: string,
    error: unknown,
  ): Promise<HttpException> {
    this.logger.error(
      `[online-payments:create] payment=${paymentId} ${this.codes(error)}`,
    );
    if (error instanceof GatewayError && error.kind === 'REFUSED') {
      try {
        await this.failUnstarted(paymentId);
      } catch (inner) {
        this.logger.error(
          `[online-payments:create] payment=${paymentId} ${describeError(inner)}`,
        );
      }
    }
    return this.failure(error);
  }

  private failure(error: unknown): HttpException {
    return error instanceof GatewayError && error.kind === 'IN_USE'
      ? new ConflictException(MSG_BUSY)
      : new BadGatewayException(MSG_GATEWAY);
  }

  private codes(error: unknown): string {
    return error instanceof GatewayError
      ? `kind=${error.kind} type=${error.type} code=${error.code ?? '-'}`
      : describeError(error);
  }

  // --- the webhook ---------------------------------------------------------------------

  /**
   * An event from the provider, verified over the raw bytes. Events for
   * sessions that are not ours (the account may serve other sites) are
   * answered and ignored, and change nothing. A failure of ours is a 500 so the
   * provider sends the event again.
   */
  async handleWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): Promise<void> {
    if (this.gateway.mode === 'OFF') throw new NotFoundException('Not found');
    if (rawBody === undefined || signature === undefined || signature === '') {
      throw new BadRequestException(MSG_BAD_REQUEST);
    }
    let event;
    try {
      event = this.gateway.readEvent(rawBody, signature);
    } catch (error) {
      if (error instanceof GatewaySignatureError) {
        throw new BadRequestException(MSG_BAD_REQUEST);
      }
      this.logger.error(`[online-payments:webhook] ${describeError(error)}`);
      throw new InternalServerErrorException(MSG_FAILED);
    }
    if (event.kind === 'IGNORED') return;
    try {
      const { session } = event;
      const paymentId = claimedPaymentId(session);
      const row =
        paymentId === null
          ? null
          : await this.prisma.onlinePayment.findUnique({
              where: { id: paymentId },
              select: PAYMENT_ROW,
            });
      if (
        row === null ||
        !ownsSession(row, session) ||
        session.livemode !== (this.gateway.mode === 'LIVE')
      ) {
        this.logger.log(
          `[online-payments:webhook] ignored session=${session.id}`,
        );
        return;
      }
      await this.applySession(
        row.id,
        session,
        event.kind === 'ASYNC_FAILED' ? 'ASYNC_FAILED' : 'SESSION',
      );
    } catch (error) {
      this.logger.error(`[online-payments:webhook] ${describeError(error)}`);
      throw new InternalServerErrorException(MSG_FAILED);
    }
  }

  // --- settling ------------------------------------------------------------------------

  /**
   * One gateway report applied to its row, in one short transaction under the
   * subject's locks. Repeating it changes nothing, so the webhook, the timer
   * and a client's second click may all do it.
   */
  async applySession(
    paymentId: string,
    session: GatewaySession,
    trigger: SettleTrigger,
  ): Promise<void> {
    const run = (): Promise<void> =>
      this.prisma.$transaction(
        (tx) => this.settleWithin(tx, paymentId, session, trigger),
        DEFAULT_TX_OPTIONS,
      );
    try {
      await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      await run();
    }
  }

  private async settleWithin(
    tx: Prisma.TransactionClient,
    paymentId: string,
    session: GatewaySession,
    trigger: SettleTrigger,
  ): Promise<void> {
    const head = await tx.onlinePayment.findUnique({
      where: { id: paymentId },
      select: { companyId: true, quotationId: true },
    });
    if (head === null) return;
    const subject: Subject = { kind: 'QUOTATION', id: head.quotationId };
    const handler = this.registry.get(subject.kind);
    const locked = await handler.lock(tx, head.companyId, subject.id);
    if (locked === null) {
      // Possible real money for a subject that is gone: a person must look.
      this.logger.error(
        `[online-payments:settle] payment=${paymentId} subject missing`,
      );
      return;
    }
    await this.lockRows(tx, head.companyId, subject);
    const row = await tx.onlinePayment.findUnique({
      where: { id: paymentId },
      select: PAYMENT_ROW,
    });
    if (row === null || !ownsSession(row, session)) {
      this.logger.log(`[online-payments:settle] ignored session=${session.id}`);
      return;
    }
    const otherPaid =
      (await tx.onlinePayment.count({
        where: {
          companyId: row.companyId,
          quotationId: row.quotationId,
          livemode: row.livemode,
          status: 'PAID',
          id: { not: row.id },
        },
      })) > 0;
    const now = new Date();
    const result = settlePayment(row, session, trigger, {
      dealOpen: locked.dealOpen,
      otherPaid,
      now,
    });
    // A session id arriving for a row with none (a crash in between) is stored now.
    const link =
      row.providerSessionId === null ? { providerSessionId: session.id } : {};
    switch (result.action) {
      case 'NONE':
        if (result.reason === 'UNEXPECTED_PAYMENT_STATUS') {
          this.logger.warn(
            `[online-payments:settle] payment=${row.id} reason=${result.reason}`,
          );
        }
        if (Object.keys(link).length > 0) {
          await tx.onlinePayment.update({
            where: { id: row.id },
            data: { ...link, checkedAt: now },
            select: { id: true },
          });
        }
        return;
      case 'MOVE':
        await tx.onlinePayment.update({
          where: { id: row.id },
          data: { status: result.status, checkedAt: now, ...link },
          select: { id: true },
        });
        this.logger.log(
          `[online-payments:settle] payment=${row.id} status=${result.status}`,
        );
        return;
      case 'PAY':
        await tx.onlinePayment.update({
          where: { id: row.id },
          data: {
            status: 'PAID',
            paidAt: result.paidAt,
            receivedAmount: result.receivedAmount,
            receivedCurrency: result.receivedCurrency,
            providerPaymentId: result.paymentReference,
            issue: result.issue,
            checkedAt: now,
            ...link,
          },
          select: { id: true },
        });
        await handler.paid(tx, {
          id: row.id,
          companyId: row.companyId,
          subjectId: subject.id,
          testMode: !row.livemode,
          amount: row.amount,
          currency: row.currency,
          receivedAmount: result.receivedAmount,
          receivedCurrency: result.receivedCurrency,
          issue: result.issue,
          paidAt: result.paidAt,
        });
        this.logger.log(
          `[online-payments:settle] payment=${row.id} status=PAID issue=${result.issue ?? '-'}`,
        );
        return;
      default: {
        const unreachable: never = result;
        return unreachable;
      }
    }
  }

  /**
   * After a commit that switched payment off or ended the link: an open
   * checkout is closed at the provider and settled from what it says. When the
   * call fails it ends by itself within the hour. Never throws.
   */
  async closeOpen(companyId: string, subject: Subject): Promise<void> {
    if (this.gateway.mode === 'OFF') return;
    try {
      const rows = await this.prisma.onlinePayment.findMany({
        where: {
          companyId,
          quotationId: subject.id,
          status: 'OPEN',
          livemode: this.gateway.mode === 'LIVE',
          providerSessionId: { not: null },
        },
        select: PAYMENT_ROW,
      });
      for (const row of rows) {
        if (row.providerSessionId === null) continue;
        try {
          const session = await this.closeAndRead(row, row.providerSessionId);
          await this.applySession(row.id, session, 'SESSION');
        } catch (error) {
          this.logger.warn(
            `[online-payments:close] payment=${row.id} ${this.codes(error)}`,
          );
        }
      }
    } catch (error) {
      this.logger.error(`[online-payments:close] ${describeError(error)}`);
    }
  }

  /**
   * What the timer asks of one row: read the session and settle it. A session
   * the provider does not know ends an attempt that is OPEN and past its time;
   * a PROCESSING one stays (the give-up rule decides). Other failures throw.
   */
  async reconcileRow(row: PaymentRow): Promise<void> {
    if (row.providerSessionId === null) {
      await this.failUnstarted(row.id);
      return;
    }
    const session = await this.fetchOrGone(
      row,
      row.providerSessionId,
      'reconcile',
    );
    if (session === 'GONE') {
      if (row.status === 'OPEN') await this.expireGone(row.id, new Date());
    } else {
      await this.applySession(row.id, session, 'SESSION');
    }
    await this.prisma.onlinePayment.updateMany({
      where: { id: row.id },
      data: { checkedAt: new Date() },
    });
  }

  /** Takes this subject's attempt rows in a fixed order, after the subject's own locks. */
  private async lockRows(
    tx: Prisma.TransactionClient,
    companyId: string,
    subject: Subject,
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT "id" FROM "OnlinePayment"
      WHERE "quotationId" = ${subject.id}::uuid AND "companyId" = ${companyId}::uuid
      ORDER BY "createdAt", "id" FOR UPDATE`;
  }
}
