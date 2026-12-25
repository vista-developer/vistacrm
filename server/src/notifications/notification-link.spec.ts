import { safeAppLink } from './notification-link';

describe('safeAppLink', () => {
  it('keeps an app path', () => {
    expect(safeAppLink('/leads/1?x=2')).toBe('/leads/1?x=2');
  });

  it.each([
    null,
    '',
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/a\nb',
    '/a\u0000b',
  ])('drops %j', (link) => {
    expect(safeAppLink(link)).toBeNull();
  });
});
