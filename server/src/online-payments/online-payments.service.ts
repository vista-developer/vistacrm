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
import { BillingMoneyRegistry } from './billing-money.registry';
import { canPayOnline, toMinorUnits } from './minor-units';
import type {
  FirstPaymentState,
  GatewayMode,
  LockedSubject,
  PaymentDb,
  PaymentRow,
  Subject,
  SubjectKind,
} from './online-payments.types';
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
  proformaId: true,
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

/** What a reservation came to: go on with a checkout, or settle other members' open ones first. */
type Reservation =
  | { kind: 'GO'; reserved: Reserved }
  | { kind: 'CLOSE_OTHERS'; rows: PaymentRow[] };

/** The subjects whose payments count together, and whether one was marked paid by hand. */
type Group = { subjects: Subject[]; paidByHand: boolean };

/** Three rounds at most: close another member's checkout, settle, start. */
const START_PASSES = 3;

/** The subject a payment row belongs to. */
export function subjectOf(
  row: Pick<PaymentRow, 'quotationId' | 'proformaId'>,
): Subject {
  if (row.quotationId !== null)
    return { kind: 'QUOTATION', id: row.quotationId };
  if (row.proformaId !== null) return { kind: 'PROFORMA', id: row.proformaId };
  throw new Error('Payment row has no subject');
}

/** The rows of one subject. */
function whereSubject(subject: Subject): Prisma.OnlinePaymentWhereInput {
  switch (subject.kind) {
    case 'QUOTATION':
      return { quotationId: subject.id };
    case 'PROFORMA':
      return { proformaId: subject.id };
    default: {
      const unreachable: never = subject.kind;
      return unreachable;
    }
  }
}

/** The columns that make a new row belong to a subject. */
function subjectColumns(
  subject: Subject,
): { quotationId: string } | { proformaId: string } {
  switch (subject.kind) {
    case 'QUOTATION':
      return { quotationId: subject.id };
    case 'PROFORMA':
      return { proformaId: subject.id };
    default: {
      const unreachable: never = subject.kind;
      return unreachable;
    }
  }
}

function whereKind(
  kind: SubjectKind,
  ids: readonly string[],
): Prisma.OnlinePaymentWhereInput {
  switch (kind) {
    case 'QUOTATION':
      return { quotationId: { in: [...ids] } };
    case 'PROFORMA':
      return { proformaId: { in: [...ids] } };
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

function whereGroup(
  companyId: string,
  subjects: readonly Subject[],
): Prisma.OnlinePaymentWhereInput {
  return { companyId, OR: subjects.map(whereSubject) };
}

function sameSubject(a: Subject, b: Subject): boolean {
  return a.kind === b.kind && a.id === b.id;
}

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
    private readonly billingMoney: BillingMoneyRegistry,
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
    kind: SubjectKind,
    subjectIds: readonly string[],
    db: Pick<PaymentDb, 'onlinePayment'> = this.prisma,
  ): Promise<Map<string, PaymentRow[]>> {
    const out = new Map<string, PaymentRow[]>();
    if (subjectIds.length === 0) return out;
    const rows = await db.onlinePayment.findMany({
      where: { companyId, ...whereKind(kind, subjectIds) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: PAYMENT_ROW,
    });
    for (const row of rows) {
      const key = subjectOf(row).id;
      const list = out.get(key) ?? [];
      list.push(row);
      out.set(key, list);
    }
    return out;
  }

  /**
   * Everything that can hold the first payment of a deal: the accepted
   * quotation (payments made before feature 20) and every first-payment
   * proforma, cancelled ones included (plan 20, 5.10).
   */
  private async membersOf(
    db: PaymentDb,
    companyId: string,
    dealId: string,
  ): Promise<
    { subject: Subject; number: string; paidByHandOn: string | null }[]
  > {
    const out: {
      subject: Subject;
      number: string;
      paidByHandOn: string | null;
    }[] = [];
    // One query per kind, side by side: this is read on the client's pages.
    const found = await Promise.all(
      [...this.registry.all()].map(async ([kind, handler]) => ({
        kind,
        members: await handler.firstPayment(db, companyId, dealId),
      })),
    );
    for (const { kind, members } of found) {
      for (const member of members) {
        out.push({
          subject: { kind, id: member.id },
          number: member.number,
          paidByHandOn: member.paidByHandOn,
        });
      }
    }
    return out;
  }

  /** The group a subject's payments are judged in: its deal's first payment, or itself alone. */
  private async groupOf(
    db: PaymentDb,
    companyId: string,
    subject: Subject,
    locked: Pick<LockedSubject, 'dealId' | 'firstPayment' | 'settledByHand'>,
  ): Promise<Group> {
    if (!locked.firstPayment) {
      return { subjects: [subject], paidByHand: locked.settledByHand };
    }
    const members = await this.membersOf(db, companyId, locked.dealId);
    const subjects = members.map((member) => member.subject);
    if (!subjects.some((member) => sameSubject(member, subject))) {
      subjects.push(subject);
    }
    return {
      subjects,
      paidByHand:
        locked.settledByHand ||
        members.some((member) => member.paidByHandOn !== null),
    };
  }

  /**
   * What the first payment of a deal is, from every place it can arrive: a
   * counting card payment on any member, or a paid-by-hand mark. Create, send,
   * the automatic job, the client pages and the deal tab all read this.
   */
  async firstPaymentState(
    db: PaymentDb,
    companyId: string,
    dealId: string,
  ): Promise<FirstPaymentState> {
    const members = await this.membersOf(db, companyId, dealId);
    const none: FirstPaymentState = {
      state: 'NONE',
      number: null,
      paidAt: null,
      paidByHandOn: null,
      testMode: false,
    };
    const byHand = members.find((member) => member.paidByHandOn !== null);
    if (byHand !== undefined) {
      return {
        state: 'PAID',
        number: byHand.number,
        paidAt: null,
        paidByHandOn: byHand.paidByHandOn,
        testMode: false,
      };
    }
    const rows =
      members.length === 0
        ? []
        : await db.onlinePayment.findMany({
            where: whereGroup(
              companyId,
              members.map((member) => member.subject),
            ),
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            select: PAYMENT_ROW,
          });
    const numberOf = (row: PaymentRow): string | null => {
      const owner = subjectOf(row);
      return (
        members.find((member) => sameSubject(member.subject, owner))?.number ??
        null
      );
    };
    const mode = this.gateway.mode;
    const paid = rows.find((row) => row.status === 'PAID' && counts(row, mode));
    if (paid !== undefined) {
      return {
        state: 'PAID',
        number: numberOf(paid),
        paidAt: paid.paidAt,
        paidByHandOn: null,
        testMode: !paid.livemode,
      };
    }
    // Money recorded by hand on the first period counts like a mark (plan 22, 5.5).
    const manual = await this.billingMoney.firstPeriodManual(
      db,
      companyId,
      dealId,
    );
    if (manual !== null) {
      return {
        state: 'PAID',
        number: null,
        paidAt: null,
        paidByHandOn: manual.paidOn,
        testMode: false,
      };
    }
    const running = rows.find(
      (row) => row.status === 'PROCESSING' && counts(row, mode),
    );
    if (running !== undefined) {
      return {
        state: 'PROCESSING',
        number: numberOf(running),
        paidAt: null,
        paidByHandOn: null,
        testMode: !running.livemode,
      };
    }
    return none;
  }

  /**
   * For cancel and mark-as-paid, under the deal lock (plan 20, 5.11): what the
   * card payments of a proforma's group say right now. `open` is a checkout
   * in the current mode that has not ended.
   */
  async groupFacts(
    db: PaymentDb,
    companyId: string,
    subject: Subject,
    group: { dealId: string; firstPayment: boolean },
  ): Promise<{ paid: boolean; processing: boolean; open: boolean }> {
    const subjects = group.firstPayment
      ? (await this.membersOf(db, companyId, group.dealId)).map(
          (member) => member.subject,
        )
      : [];
    if (!subjects.some((member) => sameSubject(member, subject))) {
      subjects.push(subject);
    }
    const rows = await db.onlinePayment.findMany({
      where: whereGroup(companyId, subjects),
      select: PAYMENT_ROW,
    });
    const mode = this.gateway.mode;
    return {
      paid: rows.some((row) => row.status === 'PAID' && counts(row, mode)),
      processing: rows.some(
        (row) => row.status === 'PROCESSING' && counts(row, mode),
      ),
      // With the gateway off nothing can be closed, so a recent page still counts.
      open: rows.some(
        (row) =>
          row.status === 'OPEN' &&
          (mode === 'OFF'
            ? row.createdAt.getTime() > Date.now() - ONLINE_PAYMENT_STALE_MS
            : row.livemode === (mode === 'LIVE')),
      ),
    };
  }

  // --- start ---------------------------------------------------------------------------

  /**
   * The Stripe page for a subject's payment. Reuses an open checkout, settles
   * a finished one and makes a new one only after the old one is closed. The
   * request carries nothing: the amount is read under the lock.
   */
  async start(companyId: string, subject: Subject): Promise<{ url: string }> {
    // Only a proforma starts a payment; a quotation only settles old ones.
    if (subject.kind !== 'PROFORMA' || this.gateway.mode === 'OFF') {
      throw new ConflictException(MSG_UNAVAILABLE);
    }
    try {
      // A pass follows a checkout that was just settled or another member's that was closed.
      for (let pass = 0; pass < START_PASSES; pass += 1) {
        const step = await this.reserve(companyId, subject);
        if (step.kind === 'CLOSE_OTHERS') {
          await this.settleOthers(step.rows, new Date());
          continue;
        }
        const url = await this.proceed(step.reserved, new Date());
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
  ): Promise<Reservation> {
    const live = this.gateway.mode === 'LIVE';
    const run = (): Promise<Reservation> =>
      this.prisma.$transaction(async (tx) => {
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, companyId, subject.id);
        if (locked === null) throw new NotFoundException(MSG_NOT_FOUND);
        const group = await this.groupOf(tx, companyId, subject, locked);
        await this.lockRows(tx, companyId, group.subjects);
        const rows = await tx.onlinePayment.findMany({
          where: whereGroup(companyId, group.subjects),
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: PAYMENT_ROW,
        });
        if (
          group.paidByHand ||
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
        const openRows = rows.filter(
          (row) => row.status === 'OPEN' && row.livemode === live,
        );
        const others = openRows.filter(
          (row) => !sameSubject(subjectOf(row), subject),
        );
        // Another member's checkout (an old quotation one) is closed first.
        if (others.length > 0) return { kind: 'CLOSE_OTHERS', rows: others };
        const open = openRows[0];
        if (open !== undefined) {
          return {
            kind: 'GO',
            reserved: {
              row: open,
              label: locked.label,
              returnPath: locked.returnPath,
            },
          };
        }
        const created = await tx.onlinePayment.create({
          data: {
            companyId,
            ...subjectColumns(subject),
            livemode: live,
            amount: locked.amount,
            currency: locked.currency,
            expiresAt: new Date(Date.now() + ONLINE_PAYMENT_SESSION_MS),
          },
          select: PAYMENT_ROW,
        });
        return {
          kind: 'GO',
          reserved: {
            row: created,
            label: locked.label,
            returnPath: locked.returnPath,
          },
        };
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  /**
   * Other members' open checkouts, closed at the provider and settled from
   * what it says. One that has no session yet and is still young is being made
   * right now: the client is asked to try again.
   */
  private async settleOthers(
    rows: readonly PaymentRow[],
    now: Date,
  ): Promise<void> {
    for (const row of rows) {
      if (row.providerSessionId === null) {
        if (now.getTime() - row.createdAt.getTime() > ONLINE_PAYMENT_STALE_MS) {
          await this.failUnstarted(row.id);
          continue;
        }
        throw new ConflictException(MSG_BUSY);
      }
      const session = await this.fetchOrGone(
        row,
        row.providerSessionId,
        'retrieve',
      );
      if (session === 'GONE') {
        await this.expireGone(row.id, now);
        continue;
      }
      const read =
        session.status === 'OPEN'
          ? await this.closeAndRead(row, session.id)
          : session;
      await this.applySession(row.id, read, 'SESSION');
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
    const subject = subjectOf(row);
    const run = (): Promise<Saved> =>
      this.prisma.$transaction(async (tx) => {
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, row.companyId, subject.id);
        const group =
          locked === null
            ? { subjects: [subject] }
            : await this.groupOf(tx, row.companyId, subject, locked);
        await this.lockRows(tx, row.companyId, group.subjects);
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
          select: { companyId: true, quotationId: true, proformaId: true },
        });
        if (head === null) return;
        const subject = subjectOf(head);
        const locked = await this.registry
          .get(subject.kind)
          .lock(tx, head.companyId, subject.id);
        if (locked === null) return;
        const group = await this.groupOf(tx, head.companyId, subject, locked);
        await this.lockRows(tx, head.companyId, group.subjects);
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
    // Engagements this run activated; kicked once the transaction has committed.
    let activated: string[] = [];
    const run = (): Promise<void> => {
      activated = [];
      return this.prisma.$transaction(
        (tx) => this.settleWithin(tx, paymentId, session, trigger, activated),
        DEFAULT_TX_OPTIONS,
      );
    };
    try {
      await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      await run();
    }
    for (const id of activated) this.billingMoney.kick(id);
  }

  private async settleWithin(
    tx: Prisma.TransactionClient,
    paymentId: string,
    session: GatewaySession,
    trigger: SettleTrigger,
    activated: string[],
  ): Promise<void> {
    const head = await tx.onlinePayment.findUnique({
      where: { id: paymentId },
      select: { companyId: true, quotationId: true, proformaId: true },
    });
    if (head === null) return;
    const subject = subjectOf(head);
    const handler = this.registry.get(subject.kind);
    const locked = await handler.lock(tx, head.companyId, subject.id);
    if (locked === null) {
      // Possible real money for a subject that is gone: a person must look.
      this.logger.error(
        `[online-payments:settle] payment=${paymentId} subject missing`,
      );
      return;
    }
    const group = await this.groupOf(tx, head.companyId, subject, locked);
    await this.lockRows(tx, head.companyId, group.subjects);
    const row = await tx.onlinePayment.findUnique({
      where: { id: paymentId },
      select: PAYMENT_ROW,
    });
    if (row === null || !ownsSession(row, session)) {
      this.logger.log(`[online-payments:settle] ignored session=${session.id}`);
      return;
    }
    // A card payment on any member in the same mode, or a mark by hand, means it was paid already.
    const otherPaid =
      group.paidByHand ||
      (await tx.onlinePayment.count({
        where: {
          ...whereGroup(row.companyId, group.subjects),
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
        // A clean card payment becomes money on the period, in this same
        // transaction under the same deal lock (plan 22, 5.3). One with an
        // issue is left for a person to check (Q15).
        if (result.issue === null && counts(row, this.gateway.mode)) {
          const engagementId = await this.billingMoney.recordWithin(tx, {
            companyId: row.companyId,
            dealId: locked.dealId,
            actorId: null,
            source: 'ONLINE',
            proformaId: row.proformaId,
            quotationId: row.quotationId,
            onlinePaymentId: row.id,
            amount: result.receivedAmount,
            currency: result.receivedCurrency,
            paidOn: null,
            paidAt: result.paidAt,
            method: 'CARD',
            reference: result.paymentReference,
            testMode: !row.livemode,
          });
          if (engagementId !== null) activated.push(engagementId);
        }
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
      const livemode = this.gateway.mode === 'LIVE';
      const rows = await this.prisma.onlinePayment.findMany({
        where: {
          companyId,
          ...whereSubject(subject),
          status: 'OPEN',
          livemode,
          providerSessionId: { not: null },
        },
        select: PAYMENT_ROW,
      });
      // A row that never got a session and is past the stale limit ends too.
      await this.prisma.onlinePayment.updateMany({
        where: {
          companyId,
          ...whereSubject(subject),
          status: 'OPEN',
          livemode,
          providerSessionId: null,
          createdAt: { lt: new Date(Date.now() - ONLINE_PAYMENT_STALE_MS) },
        },
        data: { status: 'FAILED' },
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
   * The same for every member of a deal's first payment (plan 20, 5.11): used
   * before cancel and mark-as-paid, so an open Stripe page ends first. Never throws.
   */
  async closeFirstPayment(companyId: string, dealId: string): Promise<void> {
    if (this.gateway.mode === 'OFF') return;
    try {
      const members = await this.membersOf(this.prisma, companyId, dealId);
      for (const member of members) {
        await this.closeOpen(companyId, member.subject);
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
    subjects: readonly Subject[],
  ): Promise<void> {
    const quotationIds = subjects
      .filter((subject) => subject.kind === 'QUOTATION')
      .map((subject) => subject.id);
    const proformaIds = subjects
      .filter((subject) => subject.kind === 'PROFORMA')
      .map((subject) => subject.id);
    await tx.$queryRaw`
      SELECT "id" FROM "OnlinePayment"
      WHERE "companyId" = ${companyId}::uuid
        AND ("quotationId" = ANY(${quotationIds}::uuid[]) OR "proformaId" = ANY(${proformaIds}::uuid[]))
      ORDER BY "createdAt", "id" FOR UPDATE`;
  }
}
