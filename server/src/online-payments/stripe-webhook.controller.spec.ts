/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
import {
  BadRequestException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BillingMoneyRegistry } from './billing-money.registry';
import { OnlinePaymentsService } from './online-payments.service';
import type { GatewayMode } from './online-payments.types';
import {
  GatewaySignatureError,
  type GatewayEvent,
  type GatewaySession,
  type PaymentGateway,
} from './payment-gateway';
import { PaymentSubjectRegistry } from './payment-subject.registry';
import { StripeWebhookController } from './stripe-webhook.controller';

beforeAll(() => Logger.overrideLogger(false));

const SESSION: GatewaySession = {
  id: 'cs_1',
  status: 'COMPLETE',
  payment: 'PAID',
  livemode: false,
  reference: 'b0000000-0000-4000-8000-0000000000ff',
  metadataPaymentId: null,
  amountMinor: 100,
  currency: 'AED',
  paymentReference: null,
  url: null,
  expiresAt: null,
};

function build(mode: GatewayMode, event: GatewayEvent | Error) {
  const calls: { raw: Buffer; signature: string }[] = [];
  const gateway: PaymentGateway = {
    mode,
    createSession: jest.fn(),
    retrieveSession: jest.fn(),
    expireSession: jest.fn(),
    readEvent: (raw, signature) => {
      calls.push({ raw, signature });
      if (event instanceof Error) throw event;
      return event;
    },
  };
  const findUnique = jest.fn(() => Promise.resolve(null));
  const service = new OnlinePaymentsService(
    { onlinePayment: { findUnique } } as any,
    new PaymentSubjectRegistry(),
    gateway,
    'https://app.test',
    new BillingMoneyRegistry(),
  );
  return {
    controller: new StripeWebhookController(service),
    calls,
    findUnique,
  };
}

const request = (rawBody: Buffer | undefined): any => ({ rawBody });

describe('StripeWebhookController', () => {
  it('passes the raw bytes and the signature header to the gateway and answers received', async () => {
    const h = build('TEST', { kind: 'IGNORED' });
    const raw = Buffer.from('{"a":  1}');
    await expect(
      h.controller.receive(request(raw), 't=1,v1=x'),
    ).resolves.toEqual({ received: true });
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]?.raw).toBe(raw);
    expect(h.calls[0]?.signature).toBe('t=1,v1=x');
  });

  it('answers 200 for a session that is not ours, after looking only for its own row id', async () => {
    const h = build('TEST', { kind: 'SESSION', session: SESSION });
    await expect(
      h.controller.receive(request(Buffer.from('{}')), 'sig'),
    ).resolves.toEqual({ received: true });
    expect(h.findUnique).toHaveBeenCalledTimes(1);
  });

  it('a bad signature is a 400', async () => {
    const h = build('TEST', new GatewaySignatureError());
    await expect(
      h.controller.receive(request(Buffer.from('{}')), 'bad'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a missing header or body is a 400 and the gateway is not asked', async () => {
    const h = build('TEST', { kind: 'IGNORED' });
    await expect(
      h.controller.receive(request(Buffer.from('{}')), undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      h.controller.receive(request(undefined), 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(h.calls).toHaveLength(0);
  });

  it('without keys it is a 404', async () => {
    const h = build('OFF', { kind: 'IGNORED' });
    await expect(
      h.controller.receive(request(Buffer.from('{}')), 'sig'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('our own failure is a 500, so the provider sends the event again', async () => {
    const h = build('TEST', { kind: 'SESSION', session: SESSION });
    h.findUnique.mockRejectedValueOnce(new Error('db down'));
    await expect(
      h.controller.receive(request(Buffer.from('{}')), 'sig'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
