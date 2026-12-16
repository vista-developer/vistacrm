// Lives under test:db because password-reset.service imports @nestjs/jwt (ESM-only), which plain jest cannot load.
import './helpers/env';
import { buildResetUrl } from '../src/auth/password-reset.service';

const TOKEN = 'T'.repeat(43);

describe('buildResetUrl', () => {
  it.each([
    'http://localhost:3000',
    'http://localhost:3000/',
    'http://localhost:3000///',
  ])('gives exactly one slash for CLIENT_URL %s', (clientUrl) => {
    expect(buildResetUrl(clientUrl, TOKEN)).toBe(
      `http://localhost:3000/reset-password#token=${TOKEN}`,
    );
  });

  it('puts the token in the fragment, not the query', () => {
    const url = new URL(buildResetUrl('http://localhost:3000/', TOKEN));
    expect(url.search).toBe('');
    expect(url.hash).toBe(`#token=${TOKEN}`);
  });
});
