/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call */
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { BillingMoneyRegistry } from './billing-money.registry';
import { OnlinePaymentsService } from './online-payments.service';
import type {
  GatewayMode,
  LockedSubject,
  PaymentRow,
  PaymentSubject,
} from './online-payments.types';
import {
  GatewayError,
  GatewaySignatureError,
  type CreateSessionInput,
  type GatewayEvent,
  type GatewaySession,
  type PaymentGateway,
} from './payment-gateway';
import { PaymentSubjectRegistry } from './payment-subject.registry';

beforeAll(() => Logger.overrideLogger(false));

const COMPANY = 'c0000000-0000-4000-8000-000000000001';
const PROFORMA = 'a0000000-0000-4000-8000-000000000002';
const OLD_QUOTATION = 'e0000000-0000-4000-8000-000000000003';
const OTHER_PROFORMA = 'f0000000-0000-4000-8000-000000000004';
const DEAL = 'd0000000-0000-4000-8000-000000000005';
const CLIENT_URL = 'https://app.test';
const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

type FakeSession = GatewaySession & { key: string };

/** An in-memory gateway: idempotent by key, like the real one. */
class FakeGateway implements PaymentGateway {
  mode: GatewayMode;
  sessions = new Map<string, FakeSession>();
  byKey = new Map<string, FakeSession>();
  created: CreateSessionInput[] = [];
  expired: string[] = [];
  /** Rejects every create with this error. */
  createError: GatewayError | null = null;
  /** Runs at the start of each create (call number from 1); may wait, and may return an error to reject with. */
  onCreate: ((call: number) => Promise<GatewayError | null>) | null = null;
  private calls = 0;
  failExpire = false;
  event: GatewayEvent | Error = { kind: 'IGNORED' };
  eventCalls: { raw: Buffer; signature: string }[] = [];
  private seq = 0;

  constructor(mode: GatewayMode = 'TEST') {
    this.mode = mode;
  }

  async createSession(input: CreateSessionInput): Promise<GatewaySession> {
    this.created.push(input);
    this.calls += 1;
    const hooked = this.onCreate ? await this.onCreate(this.calls) : null;
    if (hooked) throw hooked;
    if (this.createError) throw this.createError;
    const known = this.byKey.get(input.paymentId);
    if (known) return known;
    this.seq += 1;
    const session: FakeSession = {
      key: input.paymentId,
      id: `cs_${this.seq}`,
      status: 'OPEN',
      payment: 'UNPAID',
      livemode: this.mode === 'LIVE',
      reference: input.paymentId,
      metadataPaymentId: input.paymentId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      paymentReference: null,
      url: `https://pay.test/${this.seq}`,
      expiresAt: input.expiresAt,
    };
    this.sessions.set(session.id, session);
    this.byKey.set(input.paymentId, session);
    return session;
  }

  retrieveSession(id: string): Promise<GatewaySession> {
    const session = this.sessions.get(id);
    return session
      ? Promise.resolve({ ...session })
      : Promise.reject(
          new GatewayError(
            'GONE',
            'StripeInvalidRequestError',
            'resource_missing',
          ),
        );
  }

  expireSession(id: string): Promise<GatewaySession> {
    this.expired.push(id);
    const session = this.sessions.get(id);
    if (this.failExpire || !session || session.status !== 'OPEN') {
      return Promise.reject(
        new GatewayError('REFUSED', 'StripeInvalidRequestError', null),
      );
    }
    session.status = 'EXPIRED';
    session.url = null;
    return Promise.resolve({ ...session });
  }

  readEvent(raw: Buffer, signature: string): GatewayEvent {
    this.eventCalls.push({ raw, signature });
    if (this.event instanceof Error) throw this.event;
    return this.event;
  }

  /** The client paid on the provider's page. */
  pay(id: string, amountMinor?: number): void {
    const session = this.sessions.get(id);
    if (!session) throw new Error('no session');
    session.status = 'COMPLETE';
    session.payment = 'PAID';
    session.paymentReference = `pi_${id}`;
    session.url = null;
    if (amountMinor !== undefined) session.amountMinor = amountMinor;
  }
}

type DbRow = PaymentRow;

type Member = {
  kind: 'QUOTATION' | 'PROFORMA';
  id: string;
  number: string;
  paidByHandOn: string | null;
};

function build(
  setup: {
    mode?: GatewayMode;
    subject?: Partial<LockedSubject> | null;
    members?: Member[];
  } = {},
) {
  const gateway = new FakeGateway(setup.mode ?? 'TEST');
  const rows = new Map<string, DbRow>();
  const state = {
    subject:
      setup.subject === null
        ? null
        : {
            payable: true,
            dealOpen: true,
            dealId: DEAL,
            firstPayment: false,
            settledByHand: false,
            amount: D('2100.00'),
            currency: 'AED',
            label: 'Proforma invoice PI-2026-0001',
            returnPath: '/p/return',
            paidMessage: 'This proforma is already paid',
            ...setup.subject,
          },
    failFind: false,
    members: setup.members ?? ([] as Member[]),
  };
  const paid = jest.fn(() => Promise.resolve());
  const subject: PaymentSubject = {
    lock: jest.fn(() => Promise.resolve(state.subject)),
    paid,
    firstPayment: jest.fn(() =>
      Promise.resolve(state.members.filter((m) => m.kind === 'PROFORMA')),
    ),
  };
  const quotationPaid = jest.fn(() => Promise.resolve());
  // An old quotation: it can only settle, and it belongs to the first payment.
  const quotationSubject: PaymentSubject = {
    lock: jest.fn(() =>
      Promise.resolve({
        payable: false,
        dealOpen: true,
        dealId: DEAL,
        firstPayment: true,
        settledByHand: false,
        amount: D('2100.00'),
        currency: 'AED',
        label: 'Quotation QT-2026-0001 v1',
        returnPath: '/q/return',
        paidMessage: 'This quotation is already paid',
      }),
    ),
    paid: quotationPaid,
    firstPayment: jest.fn(() =>
      Promise.resolve(state.members.filter((m) => m.kind === 'QUOTATION')),
    ),
  };
  const registry = new PaymentSubjectRegistry();
  registry.register('QUOTATION', quotationSubject);
  registry.register('PROFORMA', subject);

  const matches = (row: DbRow, where: Record<string, any> = {}): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === 'OR') {
        return (want as Record<string, any>[]).some((part) =>
          matches(row, part),
        );
      }
      const have = (row as any)[key];
      if (want !== null && typeof want === 'object' && 'in' in want) {
        return (want.in as unknown[]).includes(have);
      }
      if (want !== null && typeof want === 'object' && 'lt' in want) {
        return have.getTime() < want.lt.getTime();
      }
      if (want !== null && typeof want === 'object' && 'not' in want) {
        return have !== want.not;
      }
      if (want !== null && typeof want === 'object' && 'lte' in want) {
        return have.getTime() <= want.lte.getTime();
      }
      return have === want;
    });

  const tx: any = {
    $queryRaw: jest.fn(() => Promise.resolve([])),
    onlinePayment: {
      findMany: jest.fn(({ where }: any) =>
        Promise.resolve(
          [...rows.values()]
            .filter((row) => matches(row, where))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        ),
      ),
      findUnique: jest.fn(({ where }: any) => {
        if (state.failFind) return Promise.reject(new Error('db down'));
        return Promise.resolve(rows.get(where.id) ?? null);
      }),
      create: jest.fn(({ data }: any) => {
        const running = [...rows.values()].some(
          (row) =>
            (row.quotationId ?? null) === (data.quotationId ?? null) &&
            (row.proformaId ?? null) === (data.proformaId ?? null) &&
            row.livemode === data.livemode &&
            (row.status === 'OPEN' || row.status === 'PROCESSING'),
        );
        if (running) throw new Error('unique: one running');
        const row: DbRow = {
          id: randomUUID(),
          status: 'OPEN',
          providerSessionId: null,
          providerPaymentId: null,
          receivedAmount: null,
          receivedCurrency: null,
          paidAt: null,
          issue: null,
          createdAt: new Date(),
          quotationId: null,
          proformaId: null,
          ...data,
        };
        rows.set(row.id, row);
        return Promise.resolve({ ...row });
      }),
      update: jest.fn(({ where, data }: any) => {
        const row = rows.get(where.id);
        if (!row) throw new Error('missing');
        Object.assign(row, data);
        return Promise.resolve({ ...row });
      }),
      updateMany: jest.fn(({ where, data }: any) => {
        let count = 0;
        for (const row of rows.values()) {
          if (matches(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return Promise.resolve({ count });
      }),
      count: jest.fn(({ where }: any) =>
        Promise.resolve(
          [...rows.values()].filter((r) => matches(r, where)).length,
        ),
      ),
    },
  };
  // Transactions run one after the other, like the row locks make them.
  let chain: Promise<unknown> = Promise.resolve();
  const prisma = {
    ...tx,
    $transaction: (fn: (t: unknown) => Promise<unknown>) => {
      const result = chain.then(() => fn(tx));
      chain = result.catch(() => undefined);
      return result;
    },
  };
  const service = new OnlinePaymentsService(
    prisma,
    registry,
    gateway,
    CLIENT_URL,
    new BillingMoneyRegistry(),
  );
  return {
    service,
    gateway,
    rows,
    state,
    subject,
    paid,
    quotationPaid,
    tx,
    prisma,
  };
}

const only = (rows: Map<string, DbRow>): DbRow => {
  expect(rows.size).toBe(1);
  return [...rows.values()][0];
};

describe('OnlinePaymentsService.start', () => {
  const subject = { kind: 'PROFORMA', id: PROFORMA } as const;

  it('takes the amount and currency from the locked subject and sends them in minor units', async () => {
    const h = build();
    const { url } = await h.service.start(COMPANY, subject);
    const row = only(h.rows);
    expect(row.amount.toFixed(2)).toBe('2100.00');
    expect(row.currency).toBe('AED');
    expect(row.livemode).toBe(false);
    expect(row.status).toBe('OPEN');
    expect(row.providerSessionId).toBe('cs_1');
    expect(url).toBe('https://pay.test/1');
    expect(h.gateway.created).toHaveLength(1);
    expect(h.gateway.created[0]).toMatchObject({
      paymentId: row.id,
      amountMinor: 210000,
      currency: 'AED',
      label: 'Proforma invoice PI-2026-0001',
      successUrl: `${CLIENT_URL}/p/return?result=done`,
      cancelUrl: `${CLIENT_URL}/p/return?result=cancelled`,
    });
    // The session lasts 60 minutes and nothing else about the client is sent.
    const lasts = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(lasts).toBeGreaterThan(59 * 60_000);
    expect(lasts).toBeLessThanOrEqual(60 * 60_000 + 1000);
    expect(Object.keys(h.gateway.created[0] as object).sort()).toEqual([
      'amountMinor',
      'cancelUrl',
      'currency',
      'expiresAt',
      'label',
      'paymentId',
      'successUrl',
    ]);
  });

  it('marks a payment made with live keys as live', async () => {
    const h = build({ mode: 'LIVE' });
    await h.service.start(COMPANY, subject);
    expect(only(h.rows).livemode).toBe(true);
  });

  it('reuses an open checkout: no second session', async () => {
    const h = build();
    const first = await h.service.start(COMPANY, subject);
    const second = await h.service.start(COMPANY, subject);
    expect(second.url).toBe(first.url);
    expect(h.rows.size).toBe(1);
    expect(h.gateway.created).toHaveLength(1);
  });

  it('two starts at once land on one row and one session', async () => {
    const h = build();
    const [a, b] = await Promise.all([
      h.service.start(COMPANY, subject),
      h.service.start(COMPANY, subject),
    ]);
    expect(a.url).toBe(b.url);
    expect(h.rows.size).toBe(1);
    // Both asked with the same key, so the provider made one session.
    expect(new Set(h.gateway.created.map((c) => c.paymentId)).size).toBe(1);
    expect(h.gateway.sessions.size).toBe(1);
  });

  it('closes a checkout that is about to end, settles it and makes a new one', async () => {
    const h = build();
    await h.service.start(COMPANY, subject);
    const old = only(h.rows);
    // One minute left at the provider.
    const session = h.gateway.sessions.get('cs_1') as FakeSession;
    session.expiresAt = new Date(Date.now() + 60_000);
    const { url } = await h.service.start(COMPANY, subject);
    expect(h.gateway.expired).toEqual(['cs_1']);
    expect(h.rows.get(old.id)?.status).toBe('EXPIRED');
    expect(h.rows.size).toBe(2);
    expect(url).toBe('https://pay.test/2');
  });

  it('a finished and paid checkout is settled and the client is told it is paid', async () => {
    const h = build();
    await h.service.start(COMPANY, subject);
    h.gateway.pay('cs_1');
    await expect(h.service.start(COMPANY, subject)).rejects.toThrow(
      new ConflictException('This proforma is already paid'),
    );
    expect(only(h.rows).status).toBe('PAID');
    expect(h.paid).toHaveBeenCalledTimes(1);
  });

  it('a checkout the provider says expired is settled and a new one is made', async () => {
    const h = build();
    await h.service.start(COMPANY, subject);
    const session = h.gateway.sessions.get('cs_1') as FakeSession;
    session.status = 'EXPIRED';
    session.url = null;
    const { url } = await h.service.start(COMPANY, subject);
    expect(url).toBe('https://pay.test/2');
    expect([...h.rows.values()].map((r) => r.status).sort()).toEqual([
      'EXPIRED',
      'OPEN',
    ]);
  });

  it('a row that never got a session and is older than 5 minutes ends FAILED and a new one is made', async () => {
    const h = build();
    h.rows.set('stale', {
      id: 'stale',
      companyId: COMPANY,
      quotationId: null,
      proformaId: PROFORMA,
      status: 'OPEN',
      livemode: false,
      amount: D('2100.00'),
      currency: 'AED',
      expiresAt: new Date(Date.now() + 3_000_000),
      providerSessionId: null,
      providerPaymentId: null,
      receivedAmount: null,
      receivedCurrency: null,
      paidAt: null,
      issue: null,
      createdAt: new Date(Date.now() - 6 * 60_000),
    });
    const { url } = await h.service.start(COMPANY, subject);
    expect(h.rows.get('stale')?.status).toBe('FAILED');
    expect(h.rows.size).toBe(2);
    expect(url).toBe('https://pay.test/1');
  });

  it('a definite refusal ends the new row FAILED and answers 502 without details', async () => {
    const h = build();
    h.gateway.createError = new GatewayError(
      'REFUSED',
      'StripeAuthenticationError',
      null,
    );
    const error: unknown = await h.service
      .start(COMPANY, subject)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadGatewayException);
    expect((error as Error).message).toBe(
      'The payment page could not be opened. Try again in a minute',
    );
    expect(only(h.rows).status).toBe('FAILED');
  });

  it('an unknown outcome leaves the row OPEN with no session and answers 502; the next click reuses the same key', async () => {
    const h = build();
    h.gateway.createError = new GatewayError(
      'UNKNOWN',
      'StripeConnectionError',
      null,
    );
    await expect(h.service.start(COMPANY, subject)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    const first = only(h.rows);
    expect(first.status).toBe('OPEN');
    expect(first.providerSessionId).toBeNull();
    h.gateway.createError = null;
    const { url } = await h.service.start(COMPANY, subject);
    expect(url).toBe('https://pay.test/1');
    expect(h.rows.size).toBe(1);
    expect(new Set(h.gateway.created.map((c) => c.paymentId)).size).toBe(1);
  });

  describe('two starts at once', () => {
    const inUse = new GatewayError(
      'IN_USE',
      'StripeAPIError',
      'idempotency_key_in_use',
    );
    const unknown = new GatewayError('UNKNOWN', 'StripeConnectionError', null);

    /** A waits inside its create until released; B is the second call. */
    function gate(
      h: ReturnType<typeof build>,
      second: GatewayError | null,
      first: GatewayError | null = null,
    ) {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      h.gateway.onCreate = async (call) => {
        if (call === 1) {
          await held;
          return first;
        }
        return second;
      };
      return release;
    }

    const settle = async (): Promise<void> => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
      await new Promise((resolve) => setImmediate(resolve));
    };

    it('B gets IN_USE while A is in flight: B is told to retry, nothing is failed, A gets the one session', async () => {
      const h = build();
      const release = gate(h, inUse);
      const a = h.service.start(COMPANY, subject);
      await settle();
      const b = await h.service
        .start(COMPANY, subject)
        .catch((e: unknown) => e);
      expect(b).toBeInstanceOf(ConflictException);
      expect((b as Error).message).toBe(
        'This is being changed right now. Try again',
      );
      expect(only(h.rows).status).toBe('OPEN');
      release();
      const { url } = await a;
      expect(url).toBe('https://pay.test/1');
      expect(only(h.rows)).toMatchObject({
        status: 'OPEN',
        providerSessionId: 'cs_1',
      });
      expect(h.gateway.sessions.size).toBe(1);
      expect(h.gateway.expired).toEqual([]);
    });

    it('B gets UNKNOWN while A succeeds: one live session, URL only for the OPEN row', async () => {
      const h = build();
      const release = gate(h, unknown);
      const a = h.service.start(COMPANY, subject);
      await settle();
      await expect(h.service.start(COMPANY, subject)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(only(h.rows).status).toBe('OPEN');
      release();
      await expect(a).resolves.toEqual({ url: 'https://pay.test/1' });
      expect(only(h.rows)).toMatchObject({
        status: 'OPEN',
        providerSessionId: 'cs_1',
      });
      expect(h.gateway.sessions.size).toBe(1);
    });

    it('A gets UNKNOWN while B succeeds: A answers 502, B has the one live session', async () => {
      const h = build();
      const release = gate(h, null, unknown);
      const a = h.service.start(COMPANY, subject).catch((e: unknown) => e);
      await settle();
      const b = await h.service.start(COMPANY, subject);
      expect(b.url).toBe('https://pay.test/1');
      release();
      expect(await a).toBeInstanceOf(BadGatewayException);
      expect(only(h.rows)).toMatchObject({
        status: 'OPEN',
        providerSessionId: 'cs_1',
      });
      expect(h.gateway.sessions.size).toBe(1);
      expect(h.gateway.expired).toEqual([]);
    });

    it('a create that finishes after the stale rule failed its row is closed and never handed out', async () => {
      const h = build();
      const release = gate(h, null);
      const a = h.service.start(COMPANY, subject).catch((e: unknown) => e);
      await settle();
      const row = only(h.rows);
      row.status = 'FAILED';
      release();
      // The row was settled meanwhile: A closes its session and goes round again.
      const result = await a;
      expect(h.gateway.expired).toContain('cs_1');
      expect(h.gateway.sessions.get('cs_1')?.status).toBe('EXPIRED');
      expect(result).toEqual({ url: 'https://pay.test/2' });
      expect(h.rows.get(row.id)?.providerSessionId).toBeNull();
    });
  });

  describe('switching off between reserve and save', () => {
    it('payment switched off while the session is being made: closed, nothing saved, 409', async () => {
      const h = build();
      h.gateway.onCreate = () => {
        (h.state.subject as LockedSubject).payable = false;
        return Promise.resolve(null);
      };
      await expect(h.service.start(COMPANY, subject)).rejects.toThrow(
        'Online payment is not available. Contact us',
      );
      expect(h.gateway.expired).toEqual(['cs_1']);
      expect(only(h.rows).providerSessionId).toBeNull();
    });
  });

  describe('a session the provider does not know', () => {
    const stored = (extra: Partial<DbRow>): DbRow => ({
      id: 'gone',
      companyId: COMPANY,
      quotationId: null,
      proformaId: PROFORMA,
      status: 'OPEN',
      livemode: false,
      amount: D('2100.00'),
      currency: 'AED',
      expiresAt: new Date(Date.now() + 3_000_000),
      providerSessionId: 'cs_missing',
      providerPaymentId: null,
      receivedAmount: null,
      receivedCurrency: null,
      paidAt: null,
      issue: null,
      createdAt: new Date(Date.now() - 10 * 60_000),
      ...extra,
    });

    it('before its time: a 502 and the row is left as it is', async () => {
      const h = build();
      h.rows.set('gone', stored({}));
      await expect(h.service.start(COMPANY, subject)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(h.rows.get('gone')?.status).toBe('OPEN');
    });

    it('after its time: the row ends EXPIRED and a new checkout is made', async () => {
      const h = build();
      h.rows.set('gone', stored({ expiresAt: new Date(Date.now() - 1000) }));
      const { url } = await h.service.start(COMPANY, subject);
      expect(h.rows.get('gone')?.status).toBe('EXPIRED');
      expect(h.rows.size).toBe(2);
      expect(url).toBe('https://pay.test/1');
    });

    it('the timer ends an OPEN row past its time, but leaves a PROCESSING one', async () => {
      const h = build();
      const open = stored({ expiresAt: new Date(Date.now() - 1000) });
      h.rows.set('gone', open);
      await h.service.reconcileRow(open);
      expect(h.rows.get('gone')?.status).toBe('EXPIRED');
      const processing = stored({
        id: 'proc',
        status: 'PROCESSING',
        expiresAt: new Date(Date.now() - 1000),
      });
      h.rows.set('proc', processing);
      await h.service.reconcileRow(processing);
      expect(h.rows.get('proc')?.status).toBe('PROCESSING');
    });
  });

  it('refuses when the subject is not payable, without calling the provider', async () => {
    const h = build({ subject: { payable: false } });
    await expect(h.service.start(COMPANY, subject)).rejects.toThrow(
      'Online payment is not available. Contact us',
    );
    expect(h.gateway.created).toHaveLength(0);
    expect(h.rows.size).toBe(0);
  });

  it('refuses a currency or amount that cannot be paid online', async () => {
    for (const patch of [
      { currency: 'EUR' },
      { amount: D('1.99') },
      { amount: D('1000000.00') },
    ]) {
      const h = build({ subject: patch });
      await expect(h.service.start(COMPANY, subject)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(h.rows.size).toBe(0);
    }
  });

  it('refuses without keys and when the subject is gone', async () => {
    await expect(
      build({ mode: 'OFF' }).service.start(COMPANY, subject),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      build({ subject: null }).service.start(COMPANY, subject),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('says it is being confirmed while a payment is PROCESSING', async () => {
    const h = build();
    await h.service.start(COMPANY, subject);
    const session = h.gateway.sessions.get('cs_1') as FakeSession;
    session.status = 'COMPLETE';
    session.payment = 'UNPAID';
    await expect(h.service.start(COMPANY, subject)).rejects.toThrow(
      'Your payment is being confirmed',
    );
    expect(only(h.rows).status).toBe('PROCESSING');
  });

  it('a test payment does not block a live start, and a live one does', async () => {
    const live = build({ mode: 'LIVE' });
    live.rows.set('test', {
      id: 'test',
      companyId: COMPANY,
      quotationId: null,
      proformaId: PROFORMA,
      status: 'PAID',
      livemode: false,
      amount: D('2100.00'),
      currency: 'AED',
      expiresAt: new Date(),
      providerSessionId: 'cs_old',
      providerPaymentId: 'pi_old',
      receivedAmount: D('2100.00'),
      receivedCurrency: 'AED',
      paidAt: new Date(),
      issue: null,
      createdAt: new Date(Date.now() - 86_400_000),
    });
    await expect(live.service.start(COMPANY, subject)).resolves.toHaveProperty(
      'url',
    );
    const test = build({ mode: 'TEST' });
    test.rows.set('test', { ...(live.rows.get('test') as DbRow) });
    await expect(test.service.start(COMPANY, subject)).rejects.toThrow(
      'This proforma is already paid',
    );
  });
});

describe('OnlinePaymentsService.handleWebhook', () => {
  const subject = { kind: 'PROFORMA', id: PROFORMA } as const;

  async function started() {
    const h = build();
    await h.service.start(COMPANY, subject);
    return h;
  }

  function completed(
    h: ReturnType<typeof build>,
    extra: Partial<GatewaySession> = {},
  ): void {
    h.gateway.pay('cs_1');
    h.gateway.event = {
      kind: 'SESSION',
      session: {
        ...(h.gateway.sessions.get('cs_1') as FakeSession),
        ...extra,
      },
    };
  }

  it('settles our session as PAID and hands it to the subject once', async () => {
    const h = await started();
    completed(h);
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    const row = only(h.rows);
    expect(row.status).toBe('PAID');
    expect(row.receivedAmount?.toFixed(2)).toBe('2100.00');
    expect(row.providerPaymentId).toBe('pi_cs_1');
    expect(h.paid).toHaveBeenCalledTimes(1);
    // The same event again changes nothing.
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(h.paid).toHaveBeenCalledTimes(1);
  });

  it('flags a payment of the wrong amount', async () => {
    const h = await started();
    h.gateway.pay('cs_1', 100000);
    h.gateway.event = {
      kind: 'SESSION',
      session: h.gateway.sessions.get('cs_1') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(only(h.rows)).toMatchObject({
      status: 'PAID',
      issue: 'AMOUNT_MISMATCH',
    });
  });

  it('flags money that arrives after the deal closed', async () => {
    const h = await started();
    h.state.subject = {
      ...(h.state.subject as LockedSubject),
      dealOpen: false,
    };
    completed(h);
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(only(h.rows).issue).toBe('DEAL_CLOSED');
  });

  it('late money after the attempt expired still counts', async () => {
    const h = await started();
    only(h.rows).status = 'EXPIRED';
    completed(h);
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(only(h.rows).status).toBe('PAID');
  });

  it('an async failure ends the attempt FAILED', async () => {
    const h = await started();
    h.gateway.event = {
      kind: 'ASYNC_FAILED',
      session: h.gateway.sessions.get('cs_1') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(only(h.rows).status).toBe('FAILED');
  });

  describe('events that are not ours change nothing and answer without error', () => {
    const foreign: [string, Partial<GatewaySession>][] = [
      ['no reference', { reference: null }],
      ['a reference that is not a UUID', { reference: 'order-77' }],
      [
        'an unknown UUID',
        { reference: 'b0000000-0000-4000-8000-0000000000ff' },
      ],
      ['another session id for our row', { id: 'cs_other' }],
      ['a live event while the gateway is test', { livemode: true }],
    ];
    it.each(foreign)('%s', async (_name, patch) => {
      const h = await started();
      const before = { ...only(h.rows) };
      completed(h, patch);
      await expect(
        h.service.handleWebhook(Buffer.from('{}'), 'sig'),
      ).resolves.toBeUndefined();
      expect(only(h.rows)).toEqual({ ...before });
      expect(h.paid).not.toHaveBeenCalled();
    });

    it('with no stored session, a session whose metadata is another row is ignored, ours is stored', async () => {
      const h = build();
      const id = PROFORMA.replace('a0', 'd0');
      h.rows.set(id, {
        id,
        companyId: COMPANY,
        quotationId: null,
        proformaId: PROFORMA,
        status: 'OPEN',
        livemode: false,
        amount: D('2100.00'),
        currency: 'AED',
        expiresAt: new Date(Date.now() + 3_000_000),
        providerSessionId: null,
        providerPaymentId: null,
        receivedAmount: null,
        receivedCurrency: null,
        paidAt: null,
        issue: null,
        createdAt: new Date(),
      });
      const base: GatewaySession = {
        id: 'cs_9',
        status: 'COMPLETE',
        payment: 'PAID',
        livemode: false,
        reference: id,
        metadataPaymentId: 'b0000000-0000-4000-8000-0000000000ff',
        amountMinor: 210000,
        currency: 'AED',
        paymentReference: 'pi_9',
        url: null,
        expiresAt: null,
      };
      h.gateway.event = { kind: 'SESSION', session: base };
      await h.service.handleWebhook(Buffer.from('{}'), 'sig');
      expect(h.rows.get(id)?.status).toBe('OPEN');
      h.gateway.event = {
        kind: 'SESSION',
        session: { ...base, metadataPaymentId: id },
      };
      await h.service.handleWebhook(Buffer.from('{}'), 'sig');
      expect(h.rows.get(id)).toMatchObject({
        status: 'PAID',
        providerSessionId: 'cs_9',
      });
    });
  });

  it('other event types are answered and ignored', async () => {
    const h = await started();
    h.gateway.event = { kind: 'IGNORED' };
    await expect(
      h.service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).resolves.toBeUndefined();
  });

  it('hands the raw bytes and the signature to the gateway untouched', async () => {
    const h = await started();
    const raw = Buffer.from('{"id":"evt_1",  "spaces":   true}');
    await h.service.handleWebhook(raw, 't=1,v1=abc');
    expect(h.gateway.eventCalls).toEqual([{ raw, signature: 't=1,v1=abc' }]);
    expect(h.gateway.eventCalls[0]?.raw).toBe(raw);
  });

  it('a bad or missing signature is a 400, no keys is a 404, our own failure is a 500', async () => {
    const h = await started();
    h.gateway.event = new GatewaySignatureError();
    await expect(
      h.service.handleWebhook(Buffer.from('{}'), 'bad'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      h.service.handleWebhook(Buffer.from('{}'), undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      h.service.handleWebhook(undefined, 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      build({ mode: 'OFF' }).service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(NotFoundException);

    completed(h);
    h.state.failFind = true;
    await expect(
      h.service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});

describe('OnlinePaymentsService.closeOpen', () => {
  it('closes the open checkout and settles it, and never throws', async () => {
    const h = build();
    await h.service.start(COMPANY, { kind: 'PROFORMA', id: PROFORMA });
    await h.service.closeOpen(COMPANY, { kind: 'PROFORMA', id: PROFORMA });
    expect(h.gateway.expired).toEqual(['cs_1']);
    expect(only(h.rows).status).toBe('EXPIRED');
  });

  it('leaves a paid or confirming attempt alone', async () => {
    const h = build();
    await h.service.start(COMPANY, { kind: 'PROFORMA', id: PROFORMA });
    only(h.rows).status = 'PROCESSING';
    await h.service.closeOpen(COMPANY, { kind: 'PROFORMA', id: PROFORMA });
    expect(h.gateway.expired).toEqual([]);
    expect(only(h.rows).status).toBe('PROCESSING');
  });

  it('survives a provider that refuses', async () => {
    const h = build();
    await h.service.start(COMPANY, { kind: 'PROFORMA', id: PROFORMA });
    h.gateway.failExpire = true;
    await expect(
      h.service.closeOpen(COMPANY, { kind: 'PROFORMA', id: PROFORMA }),
    ).resolves.toBeUndefined();
  });
});

// --- plan 20, 5.10: two kinds of subject and the first-payment group -------------------

const OLD_ROW = 'b0000000-0000-4000-8000-0000000000a1';
const OTHER_ROW = 'b0000000-0000-4000-8000-0000000000a2';

function row(extra: Partial<DbRow> = {}): DbRow {
  return {
    id: OLD_ROW,
    companyId: COMPANY,
    quotationId: OLD_QUOTATION,
    proformaId: null,
    status: 'OPEN',
    livemode: false,
    amount: D('2100.00'),
    currency: 'AED',
    expiresAt: new Date(Date.now() + 3_000_000),
    providerSessionId: null,
    providerPaymentId: null,
    receivedAmount: null,
    receivedCurrency: null,
    paidAt: null,
    issue: null,
    createdAt: new Date(Date.now() - 10 * 60_000),
    ...extra,
  };
}

function openAtProvider(
  h: ReturnType<typeof build>,
  sessionId: string,
  paymentId: string,
): void {
  h.gateway.sessions.set(sessionId, {
    key: paymentId,
    id: sessionId,
    status: 'OPEN',
    payment: 'UNPAID',
    livemode: false,
    reference: paymentId,
    metadataPaymentId: paymentId,
    amountMinor: 210000,
    currency: 'AED',
    paymentReference: null,
    url: `https://pay.test/${sessionId}`,
    expiresAt: new Date(Date.now() + 3_000_000),
  });
}

const FIRST: Partial<LockedSubject> = { firstPayment: true };
const quotationMember: Member = {
  kind: 'QUOTATION',
  id: OLD_QUOTATION,
  number: 'QT-2026-0001',
  paidByHandOn: null,
};
const otherProformaMember: Member = {
  kind: 'PROFORMA',
  id: OTHER_PROFORMA,
  number: 'PI-2026-0000',
  paidByHandOn: null,
};
const selfMember: Member = {
  kind: 'PROFORMA',
  id: PROFORMA,
  number: 'PI-2026-0001',
  paidByHandOn: null,
};
const proforma = { kind: 'PROFORMA', id: PROFORMA } as const;

describe('OnlinePaymentsService: two kinds of subject', () => {
  it('a quotation never starts a payment, whatever it says about itself', async () => {
    const h = build();
    await expect(
      h.service.start(COMPANY, { kind: 'QUOTATION', id: OLD_QUOTATION }),
    ).rejects.toThrow('Online payment is not available. Contact us');
    expect(h.gateway.created).toHaveLength(0);
    expect(h.rows.size).toBe(0);
  });

  it('a checkout that was open on a quotation still settles, and its notice is made', async () => {
    const h = build({ members: [quotationMember] });
    h.rows.set(OLD_ROW, row({ providerSessionId: 'cs_old' }));
    openAtProvider(h, 'cs_old', OLD_ROW);
    h.gateway.pay('cs_old');
    h.gateway.event = {
      kind: 'SESSION',
      session: h.gateway.sessions.get('cs_old') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(h.rows.get(OLD_ROW)).toMatchObject({
      status: 'PAID',
      issue: null,
    });
    expect(h.quotationPaid).toHaveBeenCalledTimes(1);
    expect(h.paid).not.toHaveBeenCalled();
  });

  it('rows are read by subject: a quotation id never matches a proforma row', async () => {
    const h = build();
    h.rows.set('a', row({ id: 'a', quotationId: null, proformaId: PROFORMA }));
    h.rows.set('b', row({ id: 'b' }));
    const byProforma = await h.service.rowsFor(
      COMPANY,
      'PROFORMA',
      [PROFORMA],
      h.prisma,
    );
    expect([...byProforma.keys()]).toEqual([PROFORMA]);
    const byQuotation = await h.service.rowsFor(
      COMPANY,
      'QUOTATION',
      [OLD_QUOTATION],
      h.prisma,
    );
    expect(byQuotation.get(OLD_QUOTATION)?.map((r) => r.id)).toEqual(['b']);
  });
});

describe('OnlinePaymentsService: the first-payment group', () => {
  it.each([
    [
      'an old quotation payment that is PAID',
      'PAID',
      'This proforma is already paid',
    ],
    [
      'an old quotation payment being confirmed',
      'PROCESSING',
      'Your payment is being confirmed',
    ],
  ] as const)('is refused with %s', async (_name, status, message) => {
    const h = build({ subject: FIRST, members: [quotationMember, selfMember] });
    h.rows.set(OLD_ROW, row({ status, providerSessionId: 'cs_old' }));
    await expect(h.service.start(COMPANY, proforma)).rejects.toThrow(message);
    expect(h.gateway.created).toHaveLength(0);
  });

  it('is refused when another first-payment proforma is paid', async () => {
    const h = build({
      subject: FIRST,
      members: [otherProformaMember, selfMember],
    });
    h.rows.set(
      OTHER_ROW,
      row({
        id: OTHER_ROW,
        quotationId: null,
        proformaId: OTHER_PROFORMA,
        status: 'PAID',
      }),
    );
    await expect(h.service.start(COMPANY, proforma)).rejects.toThrow(
      'This proforma is already paid',
    );
  });

  it('is refused when any member was marked paid by hand', async () => {
    const h = build({
      subject: FIRST,
      members: [
        { ...otherProformaMember, paidByHandOn: '2026-12-20' },
        selfMember,
      ],
    });
    await expect(h.service.start(COMPANY, proforma)).rejects.toThrow(
      'This proforma is already paid',
    );
    const own = build({ subject: { settledByHand: true } });
    await expect(own.service.start(COMPANY, proforma)).rejects.toThrow(
      'This proforma is already paid',
    );
  });

  it('a later period is its own group: an old payment on the quotation does not matter', async () => {
    const h = build({
      subject: { firstPayment: false },
      members: [quotationMember],
    });
    h.rows.set(OLD_ROW, row({ status: 'PAID', providerSessionId: 'cs_old' }));
    await expect(h.service.start(COMPANY, proforma)).resolves.toHaveProperty(
      'url',
    );
  });

  it("closes another member's open checkout at the provider, settles it, then starts", async () => {
    const h = build({ subject: FIRST, members: [quotationMember, selfMember] });
    h.rows.set(OLD_ROW, row({ providerSessionId: 'cs_old' }));
    openAtProvider(h, 'cs_old', OLD_ROW);
    const { url } = await h.service.start(COMPANY, proforma);
    expect(h.gateway.expired).toEqual(['cs_old']);
    expect(h.rows.get(OLD_ROW)?.status).toBe('EXPIRED');
    expect(h.rows.size).toBe(2);
    expect(url).toBe('https://pay.test/1');
  });

  it('money found while closing the other checkout wins: the start is refused', async () => {
    const h = build({ subject: FIRST, members: [quotationMember, selfMember] });
    h.rows.set(OLD_ROW, row({ providerSessionId: 'cs_old' }));
    openAtProvider(h, 'cs_old', OLD_ROW);
    h.gateway.pay('cs_old');
    await expect(h.service.start(COMPANY, proforma)).rejects.toThrow(
      'This proforma is already paid',
    );
    expect(h.rows.get(OLD_ROW)?.status).toBe('PAID');
    expect(h.gateway.created).toHaveLength(0);
  });

  it("another member's row with no session yet: busy while young, failed once stale", async () => {
    const young = build({
      subject: FIRST,
      members: [quotationMember, selfMember],
    });
    young.rows.set(OLD_ROW, row({ createdAt: new Date() }));
    await expect(young.service.start(COMPANY, proforma)).rejects.toThrow(
      'This is being changed right now. Try again',
    );
    expect(young.rows.get(OLD_ROW)?.status).toBe('OPEN');

    const stale = build({
      subject: FIRST,
      members: [quotationMember, selfMember],
    });
    stale.rows.set(
      OLD_ROW,
      row({ createdAt: new Date(Date.now() - 6 * 60_000) }),
    );
    await expect(
      stale.service.start(COMPANY, proforma),
    ).resolves.toHaveProperty('url');
    expect(stale.rows.get(OLD_ROW)?.status).toBe('FAILED');
  });

  it('money for this proforma that arrives after an old payment is recorded and flagged DUPLICATE', async () => {
    const h = build({ members: [quotationMember, selfMember] });
    await h.service.start(COMPANY, proforma);
    // The group appears only now: the old quotation payment was confirmed late.
    (h.state.subject as LockedSubject).firstPayment = true;
    h.rows.set(OLD_ROW, row({ status: 'PAID', providerSessionId: 'cs_old' }));
    h.gateway.pay('cs_1');
    h.gateway.event = {
      kind: 'SESSION',
      session: h.gateway.sessions.get('cs_1') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    const mine = [...h.rows.values()].find((r) => r.proformaId === PROFORMA);
    expect(mine).toMatchObject({ status: 'PAID', issue: 'DUPLICATE' });
    expect(h.paid).toHaveBeenCalledTimes(1);
  });

  it('money that arrives after a mark by hand is recorded and flagged DUPLICATE', async () => {
    const h = build();
    await h.service.start(COMPANY, proforma);
    (h.state.subject as LockedSubject).settledByHand = true;
    h.gateway.pay('cs_1');
    h.gateway.event = {
      kind: 'SESSION',
      session: h.gateway.sessions.get('cs_1') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(only(h.rows)).toMatchObject({ status: 'PAID', issue: 'DUPLICATE' });
  });

  it('a test payment on another member does not count as duplicate once live', async () => {
    const h = build({ mode: 'LIVE', members: [quotationMember, selfMember] });
    await h.service.start(COMPANY, proforma);
    (h.state.subject as LockedSubject).firstPayment = true;
    h.rows.set(OLD_ROW, row({ status: 'PAID', livemode: false }));
    h.gateway.pay('cs_1');
    h.gateway.event = {
      kind: 'SESSION',
      session: h.gateway.sessions.get('cs_1') as FakeSession,
    };
    await h.service.handleWebhook(Buffer.from('{}'), 'sig');
    const mine = [...h.rows.values()].find((r) => r.proformaId === PROFORMA);
    expect(mine).toMatchObject({ status: 'PAID', issue: null });
  });
});

describe('OnlinePaymentsService.firstPaymentState', () => {
  it('is NONE without a payment, and PAID with the number of the document it came through', async () => {
    const none = build({ members: [quotationMember] });
    await expect(
      none.service.firstPaymentState(none.prisma, COMPANY, DEAL),
    ).resolves.toMatchObject({ state: 'NONE', number: null });

    const paid = build({ members: [quotationMember, selfMember] });
    const paidAt = new Date('2026-12-20T10:00:00Z');
    paid.rows.set(OLD_ROW, row({ status: 'PAID', paidAt }));
    await expect(
      paid.service.firstPaymentState(paid.prisma, COMPANY, DEAL),
    ).resolves.toEqual({
      state: 'PAID',
      number: 'QT-2026-0001',
      paidAt,
      paidByHandOn: null,
      testMode: true,
    });
  });

  it('a mark by hand is PAID with its day; a payment being confirmed is PROCESSING', async () => {
    const hand = build({
      members: [{ ...selfMember, paidByHandOn: '2026-12-19' }],
    });
    await expect(
      hand.service.firstPaymentState(hand.prisma, COMPANY, DEAL),
    ).resolves.toMatchObject({
      state: 'PAID',
      number: 'PI-2026-0001',
      paidByHandOn: '2026-12-19',
      testMode: false,
    });
    const confirming = build({ members: [selfMember] });
    confirming.rows.set(
      'x',
      row({
        id: 'x',
        quotationId: null,
        proformaId: PROFORMA,
        status: 'PROCESSING',
      }),
    );
    await expect(
      confirming.service.firstPaymentState(confirming.prisma, COMPANY, DEAL),
    ).resolves.toMatchObject({ state: 'PROCESSING', number: 'PI-2026-0001' });
  });

  it('test payments do not count once live', async () => {
    const h = build({ mode: 'LIVE', members: [quotationMember] });
    h.rows.set(OLD_ROW, row({ status: 'PAID', livemode: false }));
    await expect(
      h.service.firstPaymentState(h.prisma, COMPANY, DEAL),
    ).resolves.toMatchObject({ state: 'NONE' });
  });
});

describe('OnlinePaymentsService.closeFirstPayment and groupFacts', () => {
  it('closes the open checkout of every member', async () => {
    const h = build({ members: [quotationMember, selfMember] });
    h.rows.set(OLD_ROW, row({ providerSessionId: 'cs_old' }));
    openAtProvider(h, 'cs_old', OLD_ROW);
    await h.service.closeFirstPayment(COMPANY, DEAL);
    expect(h.gateway.expired).toEqual(['cs_old']);
    expect(h.rows.get(OLD_ROW)?.status).toBe('EXPIRED');
  });

  it('ends an open row that never got a session once it is past the stale limit', async () => {
    const h = build({ members: [selfMember] });
    h.rows.set(
      'x',
      row({
        id: 'x',
        quotationId: null,
        proformaId: PROFORMA,
        createdAt: new Date(Date.now() - 6 * 60_000),
      }),
    );
    await h.service.closeOpen(COMPANY, proforma);
    expect(h.rows.get('x')?.status).toBe('FAILED');
  });

  it('reports paid, confirming and open across the group', async () => {
    const h = build({ members: [quotationMember, selfMember] });
    const facts = (): Promise<unknown> =>
      h.service.groupFacts(h.prisma, COMPANY, proforma, {
        dealId: DEAL,
        firstPayment: true,
      });
    await expect(facts()).resolves.toEqual({
      paid: false,
      processing: false,
      open: false,
    });
    h.rows.set(OLD_ROW, row({ status: 'OPEN', providerSessionId: 'cs_old' }));
    await expect(facts()).resolves.toMatchObject({ open: true });
    h.rows.get(OLD_ROW)!.status = 'PROCESSING';
    await expect(facts()).resolves.toMatchObject({ processing: true });
    h.rows.get(OLD_ROW)!.status = 'PAID';
    await expect(facts()).resolves.toMatchObject({ paid: true });
  });
});
