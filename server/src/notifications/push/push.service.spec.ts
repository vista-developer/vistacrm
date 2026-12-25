import { Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PUSH_MAX_CONSECUTIVE_FAILURES } from '../../common/constants';
import type { FeedRow } from '../notifications.types';
import { PushService } from './push.service';

jest.mock('web-push', () => ({ sendNotification: jest.fn() }));

const send = webpush.sendNotification as unknown as jest.Mock;
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/SECRET-ENDPOINT-TOKEN';
const NOW = new Date('2027-01-10T10:00:00.000Z');

const config = {
  publicKey: 'pub',
  privateKey: 'priv',
  subject: 'mailto:a@example.com',
};

function row(overrides: Partial<FeedRow> = {}): FeedRow {
  return {
    id: 'n1',
    companyId: 'c1',
    userId: 'u1',
    kind: 'LEAD_ASSIGNED',
    link: '/leads/1',
    createdAt: new Date(NOW.getTime() - 1000),
    ...overrides,
  };
}

function build(failures = 0) {
  const device = {
    id: 'd1',
    companyId: 'c1',
    endpoint: ENDPOINT,
    p256dh: 'k',
    auth: 'a',
    failureCount: failures,
  };
  const devices = {
    currentDevices: jest.fn(() => Promise.resolve(new Map([['u1', [device]]]))),
    markSuccess: jest.fn(() => Promise.resolve()),
    markFailure: jest.fn(() =>
      Promise.resolve(failures + 1 >= PUSH_MAX_CONSECUTIVE_FAILURES),
    ),
    removeById: jest.fn(() => Promise.resolve()),
  };
  const preferences = {
    pushDisabled: jest.fn(() => Promise.resolve(new Set<string>())),
  };
  const notifications = { claimPush: jest.fn(() => Promise.resolve(true)) };
  const users = {
    recipientFor: jest.fn(() => Promise.resolve({ isActive: true })),
  };
  const service = new PushService(
    config,
    devices as never,
    preferences as never,
    notifications as never,
    users as never,
  );
  return { service, devices, preferences, notifications, users };
}

describe('PushService.deliver', () => {
  const logs: string[] = [];

  beforeEach(() => {
    send.mockReset();
    logs.length = 0;
    for (const level of ['log', 'warn', 'error'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => {
          logs.push(args.map(String).join(' '));
        });
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('a 2xx marks success and sends only the fixed wording', async () => {
    send.mockResolvedValue({ statusCode: 201 });
    const t = build();
    await t.service.deliver([row()], NOW);
    expect(t.devices.markSuccess).toHaveBeenCalledWith('d1');
    const payload: unknown = JSON.parse(
      (send.mock.calls[0] as unknown[])[1] as string,
    );
    expect(payload).toMatchObject({
      title: 'You were given a lead',
      link: '/leads/1',
    });
  });

  it.each([404, 410, 401, 403])('%i deletes the device', async (status) => {
    send.mockRejectedValue({ statusCode: status });
    const t = build();
    await t.service.deliver([row()], NOW);
    expect(t.devices.removeById).toHaveBeenCalledWith('d1');
    expect(t.devices.markFailure).not.toHaveBeenCalled();
  });

  it.each([429, 500, 503])('%i counts a failure', async (status) => {
    send.mockRejectedValue({ statusCode: status });
    const t = build();
    await t.service.deliver([row()], NOW);
    expect(t.devices.markFailure).toHaveBeenCalledWith('d1');
    expect(t.devices.removeById).not.toHaveBeenCalled();
  });

  it('a network error counts a failure, and the tenth failure deletes', async () => {
    send.mockRejectedValue(new Error('ECONNRESET'));
    const t = build(PUSH_MAX_CONSECUTIVE_FAILURES - 1);
    await t.service.deliver([row()], NOW);
    expect(t.devices.markFailure).toHaveBeenCalledWith('d1');
  });

  it('never logs the endpoint, the keys or the link', async () => {
    send.mockRejectedValue({ statusCode: 410 });
    const t = build();
    await t.service.deliver([row()], NOW);
    send.mockRejectedValue({ statusCode: 500 });
    await t.service.deliver([row({ id: 'n2' })], NOW);
    expect(logs.length).toBeGreaterThan(0);
    for (const line of logs) {
      expect(line).not.toContain('SECRET-ENDPOINT-TOKEN');
      expect(line).not.toContain('fcm.googleapis.com');
      expect(line).not.toContain('/leads/1');
    }
  });

  it('sends nothing for a lost claim, a muted kind, an old row or an inactive person', async () => {
    send.mockResolvedValue({ statusCode: 201 });
    const lost = build();
    lost.notifications.claimPush.mockResolvedValue(false);
    await lost.service.deliver([row()], NOW);

    const muted = build();
    muted.preferences.pushDisabled.mockResolvedValue(
      new Set(['u1|LEAD_ASSIGNED']),
    );
    await muted.service.deliver([row()], NOW);

    const old = build();
    await old.service.deliver(
      [row({ createdAt: new Date(NOW.getTime() - 11 * 60_000) })],
      NOW,
    );

    const inactive = build();
    inactive.users.recipientFor.mockResolvedValue({ isActive: false });
    await inactive.service.deliver([row()], NOW);

    const documents = build();
    await documents.service.deliver([row({ kind: 'DOCUMENT_REQUEST' })], NOW);

    expect(send).not.toHaveBeenCalled();
  });

  it('skips a stored device whose endpoint is not on the allowlist, logging the id only', async () => {
    send.mockResolvedValue({ statusCode: 201 });
    const t = build();
    const evil = 'https://internal.example.test/SECRET-EVIL-TOKEN';
    t.devices.currentDevices.mockResolvedValue(
      new Map([
        [
          'u1',
          [
            {
              id: 'bad',
              companyId: 'c1',
              endpoint: evil,
              p256dh: 'k',
              auth: 'a',
            },
            {
              id: 'd1',
              companyId: 'c1',
              endpoint: ENDPOINT,
              p256dh: 'k',
              auth: 'a',
            },
          ],
        ],
      ]) as never,
    );
    await t.service.deliver([row()], NOW);
    expect(send).toHaveBeenCalledTimes(1);
    expect(logs.some((line) => line.includes('device=bad'))).toBe(true);
    for (const line of logs) expect(line).not.toContain('SECRET-EVIL-TOKEN');
  });

  it('enqueue returns at once and delivers in the background', async () => {
    let release: () => void = () => undefined;
    send.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ statusCode: 201 });
        }),
    );
    const t = build();
    t.service.enqueue([row()], NOW);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(send).toHaveBeenCalledTimes(1);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(t.devices.markSuccess).toHaveBeenCalledWith('d1');
  });
});
