import Stripe from 'stripe';
import type { StripeConfig } from '../common/config/env';
import {
  PAYMENT_GATEWAY_MAX_RETRIES,
  PAYMENT_GATEWAY_TIMEOUT_MS,
} from '../common/constants';
import {
  GatewayError,
  GatewaySignatureError,
  type CreateSessionInput,
  type GatewayEvent,
  type GatewaySession,
  type PaymentGateway,
} from './payment-gateway';
import type { GatewayMode } from './online-payments.types';

const MS_PER_SECOND = 1000;

/** The raw Checkout Session in the app's own words. Unknown values stay unknown. */
export function toGatewaySession(raw: Stripe.Checkout.Session): GatewaySession {
  const intent = raw.payment_intent;
  const status =
    raw.status === 'open'
      ? 'OPEN'
      : raw.status === 'complete'
        ? 'COMPLETE'
        : raw.status === 'expired'
          ? 'EXPIRED'
          : 'UNKNOWN';
  // Only `paid` is money received; `no_payment_required` cannot happen for a positive total.
  const payment =
    raw.payment_status === 'paid'
      ? 'PAID'
      : raw.payment_status === 'unpaid'
        ? 'UNPAID'
        : raw.payment_status === 'no_payment_required'
          ? 'NOT_REQUIRED'
          : 'UNKNOWN';
  const metadataId = raw.metadata?.onlinePaymentId;
  return {
    id: raw.id,
    status,
    payment,
    livemode: raw.livemode,
    reference: raw.client_reference_id,
    metadataPaymentId: typeof metadataId === 'string' ? metadataId : null,
    amountMinor: raw.amount_total,
    currency: raw.currency === null ? null : raw.currency.toUpperCase(),
    paymentReference:
      typeof intent === 'string' ? intent : (intent?.id ?? null),
    url: raw.url,
    expiresAt:
      typeof raw.expires_at === 'number'
        ? new Date(raw.expires_at * MS_PER_SECOND)
        : null,
  };
}

const HTTP_CONFLICT = 409;
const HTTP_CLIENT_ERROR_FROM = 400;
const HTTP_RATE_LIMIT = 429;
const HTTP_SERVER_ERROR_FROM = 500;

/**
 * Stripe's failures in the app's own terms. Error type and code only: a
 * Stripe message can quote request values. A parallel call on the same
 * idempotency key is a 409 that the SDK reports as a plain API error.
 */
export function toGatewayError(error: unknown): GatewayError {
  if (!(error instanceof Stripe.errors.StripeError)) {
    return new GatewayError('UNKNOWN', 'unknown', null);
  }
  const code = error.code ?? null;
  const status = error.statusCode;
  const make = (kind: GatewayError['kind']): GatewayError =>
    new GatewayError(kind, error.type, code);
  if (status === HTTP_CONFLICT || code === 'idempotency_key_in_use') {
    return make('IN_USE');
  }
  if (code === 'resource_missing') return make('GONE');
  if (
    status !== undefined &&
    status >= HTTP_CLIENT_ERROR_FROM &&
    status < HTTP_SERVER_ERROR_FROM &&
    status !== HTTP_RATE_LIMIT
  ) {
    return make('REFUSED');
  }
  // Connection trouble, a timeout, a rate limit or a 5xx: the call may have worked.
  return make('UNKNOWN');
}

/**
 * The only file that imports `stripe` (plan 19b, 5.2). Hosted Checkout in
 * payment mode, one line, the exact currency quoted. The pinned API version of
 * the SDK is used; none is passed. Nothing here logs a URL, a body or the key.
 */
export class StripeGateway implements PaymentGateway {
  readonly mode: GatewayMode;
  private readonly client: Stripe;
  private readonly webhookSecret: string;

  constructor(config: StripeConfig) {
    this.mode = config.mode;
    this.webhookSecret = config.webhookSecret;
    this.client = new Stripe(config.secretKey, {
      timeout: PAYMENT_GATEWAY_TIMEOUT_MS,
      maxNetworkRetries: PAYMENT_GATEWAY_MAX_RETRIES,
    });
  }

  async createSession(input: CreateSessionInput): Promise<GatewaySession> {
    try {
      const session = await this.client.checkout.sessions.create(
        {
          mode: 'payment',
          client_reference_id: input.paymentId,
          metadata: { onlinePaymentId: input.paymentId },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: input.currency.toLowerCase(),
                unit_amount: input.amountMinor,
                product_data: { name: input.label },
              },
            },
          ],
          expires_at: Math.floor(input.expiresAt.getTime() / MS_PER_SECOND),
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          adaptive_pricing: { enabled: false },
        },
        { idempotencyKey: input.paymentId },
      );
      return toGatewaySession(session);
    } catch (error) {
      throw toGatewayError(error);
    }
  }

  async retrieveSession(sessionId: string): Promise<GatewaySession> {
    try {
      return toGatewaySession(
        await this.client.checkout.sessions.retrieve(sessionId),
      );
    } catch (error) {
      throw toGatewayError(error);
    }
  }

  async expireSession(sessionId: string): Promise<GatewaySession> {
    try {
      return toGatewaySession(
        await this.client.checkout.sessions.expire(sessionId),
      );
    } catch (error) {
      throw toGatewayError(error);
    }
  }

  readEvent(rawBody: Buffer, signature: string): GatewayEvent {
    let event: Stripe.Event;
    try {
      event = this.client.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch {
      // A wrong signature, an old timestamp and a body that is no event at
      // all are the same answer: a bad request from the sender.
      throw new GatewaySignatureError();
    }
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        return {
          kind: 'SESSION',
          session: toGatewaySession(event.data.object),
        };
      case 'checkout.session.async_payment_failed':
        return {
          kind: 'ASYNC_FAILED',
          session: toGatewaySession(event.data.object),
        };
      default:
        return { kind: 'IGNORED' };
    }
  }
}

/** No keys: every call fails the same way and nothing leaves the server. */
export class OffGateway implements PaymentGateway {
  readonly mode: GatewayMode = 'OFF';

  createSession(): Promise<GatewaySession> {
    return Promise.reject(new GatewayError('REFUSED', 'off', null));
  }

  retrieveSession(): Promise<GatewaySession> {
    return Promise.reject(new GatewayError('REFUSED', 'off', null));
  }

  expireSession(): Promise<GatewaySession> {
    return Promise.reject(new GatewayError('REFUSED', 'off', null));
  }

  readEvent(): GatewayEvent {
    throw new GatewayError('REFUSED', 'off', null);
  }
}
