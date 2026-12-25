import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { MetaConfig } from '../common/config/env';
jest.mock('../users/users.service', () => ({ UsersService: class {} }));
jest.mock('../leads/leads.service', () => ({ LeadsService: class {} }));
import { MetaWebhookService } from './meta-webhook.service';

const config: MetaConfig = {
  appId: '1',
  appSecret: 'a'.repeat(32),
  loginConfigId: '2',
  webhookVerifyToken: 'verify-token-123456',
  encryptionKey: Buffer.alloc(32, 1),
};

type Fakes = {
  pages: { companyId: string; metaPageId: string }[];
  created: unknown[];
  createdCount: number;
};

function build(): { service: MetaWebhookService; fakes: Fakes } {
  const fakes: Fakes = { pages: [], created: [], createdCount: 1 };
  const prisma = {
    metaPage: { findMany: () => Promise.resolve(fakes.pages) },
    metaLeadForm: { findMany: () => Promise.resolve([]) },
    metaLeadEvent: {
      createMany: (args: { data: unknown[] }) => {
        fakes.created.push(...args.data);
        return Promise.resolve({ count: args.data.length });
      },
    },
    metaConnection: { updateMany: () => Promise.resolve({ count: 1 }) },
  };
  const service = new MetaWebhookService(prisma as never, {} as never, config);
  return { service, fakes };
}

const delivery = (extra: Record<string, unknown> = {}): Buffer =>
  Buffer.from(
    JSON.stringify({
      object: 'page',
      entry: [
        {
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: '10',
                page_id: '55',
                form_id: '66',
                ...extra,
              },
            },
          ],
        },
      ],
    }),
  );
const sig = (raw: Buffer): string =>
  `sha256=${createHmac('sha256', config.appSecret).update(raw).digest('hex')}`;

describe('MetaWebhookService verify', () => {
  const { service } = build();

  it('answers the challenge for our token', () => {
    expect(
      service.verify({
        'hub.mode': 'subscribe',
        'hub.verify_token': config.webhookVerifyToken,
        'hub.challenge': 'abc_123-XYZ',
      }),
    ).toBe('abc_123-XYZ');
  });

  it.each([
    ['wrong token', { 'hub.verify_token': 'nope' }],
    ['wrong mode', { 'hub.mode': 'unsubscribe' }],
    ['bad challenge', { 'hub.challenge': '<script>' }],
    ['no challenge', { 'hub.challenge': undefined }],
  ])('refuses %s', (_name, over) => {
    expect(() =>
      service.verify({
        'hub.mode': 'subscribe',
        'hub.verify_token': config.webhookVerifyToken,
        'hub.challenge': 'abc',
        ...over,
      }),
    ).toThrow(ForbiddenException);
  });
});

describe('MetaWebhookService receive', () => {
  it('stores a signed delivery for a switched-on Page', async () => {
    const { service, fakes } = build();
    fakes.pages = [{ companyId: 'c1', metaPageId: '55' }];
    const raw = delivery();
    await service.receive(raw, sig(raw));
    expect(fakes.created).toHaveLength(1);
    expect(fakes.created[0]).toMatchObject({
      companyId: 'c1',
      leadgenId: '10',
      via: 'WEBHOOK',
    });
  });

  it('skips a Page that is not switched on', async () => {
    const { service, fakes } = build();
    const raw = delivery();
    await service.receive(raw, sig(raw));
    expect(fakes.created).toHaveLength(0);
  });

  it('refuses a wrong signature and stores nothing', async () => {
    const { service, fakes } = build();
    fakes.pages = [{ companyId: 'c1', metaPageId: '55' }];
    const raw = delivery();
    await expect(
      service.receive(raw, 'sha256=' + '0'.repeat(64)),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.receive(raw, undefined)).rejects.toThrow(
      ForbiddenException,
    );
    expect(fakes.created).toHaveLength(0);
  });

  it('answers 400 for a signed body that is not a page delivery', async () => {
    const { service } = build();
    const raw = Buffer.from('{"object":"user"}');
    await expect(service.receive(raw, sig(raw))).rejects.toThrow(
      BadRequestException,
    );
  });
});
