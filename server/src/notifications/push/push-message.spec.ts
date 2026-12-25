import { NotificationKind } from '../../generated/prisma/client';
import { buildPushMessage, PUSH_BODY, pushTitle } from './push-message';

describe('push messages', () => {
  it('maps every kind except DOCUMENT_REQUEST to a fixed title', () => {
    for (const kind of Object.values(NotificationKind)) {
      const title = pushTitle(kind);
      if (kind === 'DOCUMENT_REQUEST') expect(title).toBeNull();
      else expect(title).toEqual(expect.any(String));
    }
  });

  it('never sends a document request', () => {
    expect(
      buildPushMessage({ id: 'n1', kind: 'DOCUMENT_REQUEST', link: '/x' }),
    ).toBeNull();
  });

  it('carries only the fixed wording, the id, the kind and the link', () => {
    const message = buildPushMessage({
      id: 'n1',
      kind: 'LEAD_ASSIGNED',
      link: '/leads/abc',
      // Extra fields (a stored title or body) must never reach the payload.
      ...({ title: 'Asha gave you Acme LLC', body: 'AED 5,000' } as object),
    });
    expect(message).toEqual({
      v: 1,
      id: 'n1',
      kind: 'LEAD_ASSIGNED',
      title: 'You were given a lead',
      body: PUSH_BODY,
      link: '/leads/abc',
    });
    const text = JSON.stringify(message);
    expect(text).not.toContain('Acme');
    expect(text).not.toContain('5,000');
  });

  it('turns an unsafe link into null', () => {
    for (const link of ['//evil.test', 'https://evil.test', 'javascript:1']) {
      expect(
        buildPushMessage({ id: 'n1', kind: 'PAYMENT_DUE', link })?.link,
      ).toBeNull();
    }
    expect(
      buildPushMessage({ id: 'n1', kind: 'PAYMENT_DUE', link: null })?.link,
    ).toBeNull();
  });
});
