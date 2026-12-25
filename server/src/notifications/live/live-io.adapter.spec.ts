import { originAllowed } from './live-io.adapter';

describe('originAllowed', () => {
  it('accepts only an Origin equal to CLIENT_URL', () => {
    expect(
      originAllowed('http://localhost:3000', 'http://localhost:3000'),
    ).toBe(true);
    expect(
      originAllowed('http://localhost:3001', 'http://localhost:3000'),
    ).toBe(false);
    expect(
      originAllowed('http://localhost:3000.evil.test', 'http://localhost:3000'),
    ).toBe(false);
    expect(originAllowed('null', 'http://localhost:3000')).toBe(false);
  });

  it('refuses a request with no Origin', () => {
    expect(originAllowed(undefined, 'http://localhost:3000')).toBe(false);
  });
});
