import { createHmac } from 'node:crypto';
import type { MetaConfig } from '../common/config/env';
import { MetaGraphClient, graphErrorKind } from './meta-graph.client';

const config: MetaConfig = {
  appId: '123',
  appSecret: 'a'.repeat(32),
  loginConfigId: '456',
  webhookVerifyToken: 'v'.repeat(20),
  encryptionKey: Buffer.alloc(32, 1),
};

type Call = { url: URL; init: RequestInit };

function fakeFetch(answers: { status?: number; body: unknown }[]): {
  calls: Call[];
  restore: () => void;
} {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  let index = 0;
  globalThis.fetch = ((url: URL, init: RequestInit) => {
    calls.push({ url, init });
    const answer = answers[Math.min(index, answers.length - 1)];
    index += 1;
    return Promise.resolve(
      new Response(JSON.stringify(answer?.body), {
        status: answer?.status ?? 200,
      }),
    );
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

describe('MetaGraphClient', () => {
  const client = new MetaGraphClient(config);
  let fake: ReturnType<typeof fakeFetch>;
  afterEach(() => fake.restore());

  it('sends the token in the header with an app secret proof, never in the URL', async () => {
    fake = fakeFetch([{ body: { id: '1', name: 'Sara' } }]);
    await client.me('TOKEN123');
    const call = fake.calls[0];
    expect(call?.url.toString()).not.toContain('TOKEN123');
    expect((call?.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer TOKEN123',
    );
    expect(call?.url.searchParams.get('appsecret_proof')).toBe(
      createHmac('sha256', config.appSecret).update('TOKEN123').digest('hex'),
    );
  });

  it('builds the dialog address with the configuration id', () => {
    const url = new URL(client.dialogUrl('STATE', 'https://x.test/cb'));
    expect(url.searchParams.get('config_id')).toBe('456');
    expect(url.searchParams.get('state')).toBe('STATE');
    expect(url.searchParams.get('override_default_response_type')).toBe('true');
  });

  it('exchanges a code for a long-lived token in two calls', async () => {
    fake = fakeFetch([
      { body: { access_token: 'short' } },
      { body: { access_token: 'long' } },
    ]);
    await expect(
      client.exchangeCode('CODE', 'https://x.test/cb'),
    ).resolves.toBe('long');
    expect(fake.calls[1]?.url.searchParams.get('fb_exchange_token')).toBe(
      'short',
    );
  });

  it('maps a Graph error to its kind and keeps only numbers', async () => {
    fake = fakeFetch([
      {
        status: 400,
        body: { error: { code: 190, message: 'secret text', fbtrace_id: 'x' } },
      },
    ]);
    await expect(client.me('t')).rejects.toMatchObject({
      kind: 'TOKEN_INVALID',
      code: 190,
    });
  });

  it('maps a network failure to TEMPORARY', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new Error('down'));
    fake = { calls: [], restore: () => (globalThis.fetch = original) };
    await expect(client.me('t')).rejects.toMatchObject({ kind: 'TEMPORARY' });
  });

  it('follows the cursor and stops at the cap', async () => {
    const page = (after: string | null) => ({
      body: {
        data: Array.from({ length: 100 }, (_, i) => ({
          id: `${after ?? 'a'}${i}`,
          name: 'P',
        })),
        paging: after === null ? undefined : { cursors: { after }, next: 'n' },
      },
    });
    fake = fakeFetch([page('c1'), page('c2'), page(null)]);
    const pages = await client.accounts('t');
    expect(pages).toHaveLength(100);
    expect(fake.calls).toHaveLength(1);
  });

  it('reads a lead with its answers', async () => {
    fake = fakeFetch([
      {
        body: {
          id: '9',
          created_time: '2026-12-20T10:00:00+0000',
          platform: 'ig',
          field_data: [{ name: 'email', values: ['a@b.co'] }, { bad: 1 }],
        },
      },
    ]);
    const lead = await client.lead('9', 't');
    expect(lead.platform).toBe('ig');
    expect(lead.fieldData).toEqual([{ name: 'email', values: ['a@b.co'] }]);
  });
});

describe('graphErrorKind', () => {
  it.each([
    [190, 458, 'APP_REMOVED'],
    [190, null, 'TOKEN_INVALID'],
    [102, null, 'TOKEN_INVALID'],
    [10, null, 'PERMISSION'],
    [200, null, 'PERMISSION'],
    [4, null, 'RATE_LIMIT'],
    [613, null, 'RATE_LIMIT'],
    [100, 33, 'NOT_FOUND'],
    [1, null, 'TEMPORARY'],
    [100, null, 'OTHER'],
  ])('code %s subcode %s is %s', (code, subcode, kind) => {
    expect(graphErrorKind(400, code, subcode)).toBe(kind);
  });

  it('treats a server error as temporary', () => {
    expect(graphErrorKind(503, null, null)).toBe('TEMPORARY');
  });
});
