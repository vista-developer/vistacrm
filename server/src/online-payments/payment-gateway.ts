import type { GatewayMode } from './online-payments.types';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

/**
 * A checkout session in the app's own words. Unknown provider values are kept
 * as `UNKNOWN` and never count as money received.
 */
export type GatewaySession = {
  id: string;
  /** `open` is still payable; `complete` the client finished; `expired` ended unpaid. */
  status: 'OPEN' | 'COMPLETE' | 'EXPIRED' | 'UNKNOWN';
  /** Only `PAID` is money received. `NOT_REQUIRED` is a zero charge and counts as not paid. */
  payment: 'PAID' | 'UNPAID' | 'NOT_REQUIRED' | 'UNKNOWN';
  livemode: boolean;
  /** Our row id, as sent. */
  reference: string | null;
  metadataPaymentId: string | null;
  /** Smallest currency unit; null when the provider did not say. */
  amountMinor: number | null;
  /** Upper case. */
  currency: string | null;
  paymentReference: string | null;
  /** Only while open; never stored or logged. */
  url: string | null;
  expiresAt: Date | null;
};

export type GatewayEvent =
  | { kind: 'SESSION'; session: GatewaySession }
  | { kind: 'ASYNC_FAILED'; session: GatewaySession }
  | { kind: 'IGNORED' };

export type CreateSessionInput = {
  /** Our row id: the idempotency key and the reference. */
  paymentId: string;
  amountMinor: number;
  /** Upper case. */
  currency: string;
  label: string;
  expiresAt: Date;
  successUrl: string;
  cancelUrl: string;
};

/** The signature did not match or was missing: a 400 for the sender. */
export class GatewaySignatureError extends Error {
  constructor() {
    super('invalid signature');
    this.name = 'GatewaySignatureError';
  }
}

/**
 * What a failed call means for the app, whatever the provider calls it.
 * IN_USE: a parallel call with the same key is still running.
 * GONE: the resource does not exist.
 * REFUSED: a definite refusal (bad request, auth, permission); nothing was made.
 * UNKNOWN: the outcome is not known (connection, timeout, rate limit, 5xx).
 */
export type GatewayErrorKind = 'IN_USE' | 'GONE' | 'REFUSED' | 'UNKNOWN';

/** The provider refused or could not be reached. Carries codes only, never a body. */
export class GatewayError extends Error {
  constructor(
    readonly kind: GatewayErrorKind,
    readonly type: string,
    readonly code: string | null,
  ) {
    super(`gateway error ${kind} ${type}${code === null ? '' : ` ${code}`}`);
    this.name = 'GatewayError';
  }
}

/** The one place the provider is spoken to. No method here touches the database. */
export type PaymentGateway = {
  readonly mode: GatewayMode;
  createSession(input: CreateSessionInput): Promise<GatewaySession>;
  retrieveSession(sessionId: string): Promise<GatewaySession>;
  /** Fails with `GatewayError` when the session is not open any more: retrieve it then. */
  expireSession(sessionId: string): Promise<GatewaySession>;
  /** Verifies the signature over the raw bytes. Throws `GatewaySignatureError`. */
  readEvent(rawBody: Buffer, signature: string): GatewayEvent;
};
