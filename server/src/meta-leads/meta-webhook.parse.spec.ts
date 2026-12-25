import { dateOfCreatedTime, parseWebhook } from './meta-webhook.parse';

function body(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(value), 'utf8');
}

const change = (value: Record<string, unknown>, field = 'leadgen') => ({
  field,
  value,
});

const good = {
  leadgen_id: '123456789',
  page_id: '555',
  form_id: '777',
  ad_id: '9',
  adgroup_id: '8',
  created_time: 1_700_000_000,
};

describe('parseWebhook', () => {
  it('keeps only leadgen changes with numeric ids', () => {
    const result = parseWebhook(
      body({
        object: 'page',
        entry: [
          {
            id: '555',
            changes: [
              change(good),
              change(good, 'feed'),
              change({ ...good, leadgen_id: 'abc' }),
              change({ ...good, page_id: '1; DROP' }),
              change({ ...good, form_id: undefined }),
            ],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      leadgenId: '123456789',
      pageId: '555',
      formId: '777',
      adId: '9',
      adsetId: '8',
    });
    expect(result.changes[0]?.createdAt?.getTime()).toBe(1_700_000_000_000);
  });

  it('ignores unknown fields and a bad ad id', () => {
    const result = parseWebhook(
      body({
        object: 'page',
        extra: true,
        entry: [{ changes: [change({ ...good, ad_id: 'x', other: 1 })] }],
      }),
    );
    expect(result.ok && result.changes[0]?.adId).toBeNull();
  });

  it('refuses anything that is not a page delivery', () => {
    expect(parseWebhook(Buffer.from('not json'))).toEqual({ ok: false });
    expect(parseWebhook(body({ object: 'user', entry: [] }))).toEqual({
      ok: false,
    });
    expect(parseWebhook(body([]))).toEqual({ ok: false });
  });

  it('refuses more than 1,000 changes', () => {
    const many = Array.from({ length: 1001 }, () => change(good));
    expect(
      parseWebhook(body({ object: 'page', entry: [{ changes: many }] })),
    ).toEqual({ ok: false });
    expect(
      parseWebhook(
        body({ object: 'page', entry: [{ changes: many.slice(0, 1000) }] }),
      ).ok,
    ).toBe(true);
  });
});

describe('dateOfCreatedTime', () => {
  it('reads a normal time and rejects invalid or absurd ones', () => {
    expect(dateOfCreatedTime(1_766_000_000)?.toISOString()).toBe(
      new Date(1_766_000_000_000).toISOString(),
    );
    expect(dateOfCreatedTime(1e18)).toBeNull();
    expect(dateOfCreatedTime(Number.NaN)).toBeNull();
    expect(dateOfCreatedTime(-5)).toBeNull();
    expect(dateOfCreatedTime(100)).toBeNull();
    expect(dateOfCreatedTime('1766000000')).toBeNull();
    expect(dateOfCreatedTime(Date.now() / 1000 + 10 * 86_400)).toBeNull();
  });
});
