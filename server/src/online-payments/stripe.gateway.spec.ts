import Stripe from 'stripe';
import { GatewaySignatureError } from './payment-gateway';
import {
  StripeGateway,
  toGatewayError,
  toGatewaySession,
} from './stripe.gateway';

// Obvious fake values: no network is used and nothing here is a real key.
const KEY = 'sk_test_' + 'x'.repeat(24);
const SECRET = 'whsec_' + 'y'.repeat(24);
const ID = '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60';

function session(
  extra: Partial<Stripe.Checkout.Session> = {},
): Stripe.Checkout.Session {
  return {
    id: 'cs_test_1',
    status: 'complete',
    payment_status: 'paid',
    livemode: false,
    client_reference_id: ID,
    metadata: { onlinePaymentId: ID },
    amount_total: 210000,
    currency: 'aed',
    payment_intent: 'pi_1',
    url: null,
    expires_at: 1_800_000_000,
    ...extra,
  } as Stripe.Checkout.Session;
}

describe('toGatewaySession', () => {
  it('maps a paid session in our own words', () => {
    expect(toGatewaySession(session())).toEqual({
      id: 'cs_test_1',
      status: 'COMPLETE',
      payment: 'PAID',
      livemode: false,
      reference: ID,
      metadataPaymentId: ID,
      amountMinor: 210000,
      currency: 'AED',
      paymentReference: 'pi_1',
      url: null,
      expiresAt: new Date(1_800_000_000_000),
    });
  });

  it('only "paid" is money; no_payment_required and unknown values are not', () => {
    expect(
      toGatewaySession(session({ payment_status: 'unpaid' })).payment,
    ).toBe('UNPAID');
    expect(
      toGatewaySession(session({ payment_status: 'no_payment_required' }))
        .payment,
    ).toBe('NOT_REQUIRED');
    expect(
      toGatewaySession(session({ payment_status: 'something_new' as 'paid' }))
        .payment,
    ).toBe('UNKNOWN');
    expect(
      toGatewaySession(session({ status: 'something_new' as 'open' })).status,
    ).toBe('UNKNOWN');
  });

  it('reads an expanded payment intent and missing metadata', () => {
    const mapped = toGatewaySession(
      session({
        payment_intent: { id: 'pi_2' } as Stripe.PaymentIntent,
        metadata: null,
        client_reference_id: null,
      }),
    );
    expect(mapped.paymentReference).toBe('pi_2');
    expect(mapped.metadataPaymentId).toBeNull();
    expect(mapped.reference).toBeNull();
  });
});

describe('StripeGateway.readEvent', () => {
  const gateway = new StripeGateway({
    secretKey: KEY,
    webhookSecret: SECRET,
    mode: 'TEST',
  });
  const stripe = new Stripe(KEY);
  const body = (type: string): Buffer =>
    Buffer.from(
      JSON.stringify({
        id: 'evt_1',
        object: 'event',
        type,
        data: { object: session() },
      }),
    );
  const sign = (raw: Buffer, secret = SECRET): string =>
    stripe.webhooks.generateTestHeaderString({
      payload: raw.toString('utf8'),
      secret,
    });

  it('verifies the signature over the raw bytes and maps the handled events', () => {
    const completed = body('checkout.session.completed');
    expect(gateway.readEvent(completed, sign(completed))).toMatchObject({
      kind: 'SESSION',
      session: { id: 'cs_test_1', payment: 'PAID' },
    });
    const failed = body('checkout.session.async_payment_failed');
    expect(gateway.readEvent(failed, sign(failed)).kind).toBe('ASYNC_FAILED');
    const succeeded = body('checkout.session.async_payment_succeeded');
    expect(gateway.readEvent(succeeded, sign(succeeded)).kind).toBe('SESSION');
  });

  it('answers IGNORED for other, correctly signed events', () => {
    const other = body('charge.succeeded');
    expect(gateway.readEvent(other, sign(other))).toEqual({ kind: 'IGNORED' });
  });

  it('refuses a wrong secret, a changed body and a garbage header', () => {
    const raw = body('checkout.session.completed');
    expect(() => gateway.readEvent(raw, sign(raw, 'whsec_other'))).toThrow(
      GatewaySignatureError,
    );
    const signed = sign(raw);
    expect(() =>
      gateway.readEvent(Buffer.concat([raw, Buffer.from(' ')]), signed),
    ).toThrow(GatewaySignatureError);
    expect(() => gateway.readEvent(raw, 'garbage')).toThrow(
      GatewaySignatureError,
    );
  });
});

describe('toGatewayError (real Stripe error classes)', () => {
  const make = (raw: {
    type: string;
    statusCode?: number;
    code?: string;
    message?: string;
  }): unknown => Stripe.errors.StripeError.generate(raw as never);

  it('a parallel call on the same key is IN_USE, although the SDK calls it an API error', () => {
    const error = make({
      type: 'invalid_request_error',
      statusCode: 409,
      code: 'idempotency_key_in_use',
    });
    expect(error).toBeInstanceOf(Stripe.errors.StripeAPIError);
    expect(toGatewayError(error)).toMatchObject({
      kind: 'IN_USE',
      code: 'idempotency_key_in_use',
    });
  });

  it('a missing resource is GONE', () => {
    expect(
      toGatewayError(
        make({
          type: 'invalid_request_error',
          statusCode: 404,
          code: 'resource_missing',
        }),
      ).kind,
    ).toBe('GONE');
  });

  it('definite client errors, including auth and permission, are REFUSED', () => {
    for (const statusCode of [400, 401, 402, 403]) {
      expect(
        toGatewayError(make({ type: 'invalid_request_error', statusCode }))
          .kind,
      ).toBe('REFUSED');
    }
    // A key reused with other parameters is a definite refusal too.
    expect(
      toGatewayError(make({ type: 'idempotency_error', statusCode: 400 })).kind,
    ).toBe('REFUSED');
  });

  it('rate limits, server errors, connection trouble and anything else are UNKNOWN', () => {
    expect(
      toGatewayError(make({ type: 'rate_limit_error', statusCode: 429 })).kind,
    ).toBe('UNKNOWN');
    expect(
      toGatewayError(make({ type: 'api_error', statusCode: 500 })).kind,
    ).toBe('UNKNOWN');
    expect(
      toGatewayError(make({ type: 'api_error', statusCode: 503 })).kind,
    ).toBe('UNKNOWN');
    expect(
      toGatewayError(new Stripe.errors.StripeConnectionError({})).kind,
    ).toBe('UNKNOWN');
    expect(toGatewayError(new Error('boom'))).toMatchObject({
      kind: 'UNKNOWN',
      type: 'unknown',
    });
  });

  it('carries no message from the provider', () => {
    const error = toGatewayError(
      make({
        type: 'invalid_request_error',
        statusCode: 400,
        message: 'secret detail 4242',
      }),
    );
    expect(error.message).not.toContain('4242');
  });
});
