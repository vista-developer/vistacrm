import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { INVALID_RESET_LINK } from '../auth.types';
import { ForgotPasswordDto } from './forgot-password.dto';
import { ResetPasswordDto } from './reset-password.dto';

const TOKEN = 'A'.repeat(43);
const GOOD_PW = 'Abcdef1!';

async function errorsOf(
  body: Record<string, unknown>,
): Promise<Record<string, string[]>> {
  const errors = await validate(plainToInstance(ResetPasswordDto, body));
  const out: Record<string, string[]> = {};
  for (const e of errors) out[e.property] = Object.values(e.constraints ?? {});
  return out;
}

describe('ResetPasswordDto', () => {
  it('accepts a 43-char base64url token and a compliant password', async () => {
    expect(await errorsOf({ token: TOKEN, newPassword: GOOD_PW })).toEqual({});
    expect(
      await errorsOf({
        token: 'a-_Z0'.repeat(8) + 'abc',
        newPassword: GOOD_PW,
      }),
    ).toEqual({});
  });

  it.each([
    ['42 chars', 'A'.repeat(42)],
    ['44 chars', 'A'.repeat(44)],
    ['plus', 'A'.repeat(42) + '+'],
    ['slash', 'A'.repeat(42) + '/'],
    ['padding', 'A'.repeat(42) + '='],
    ['empty', ''],
  ])('rejects a token with %s using INVALID_RESET_LINK', async (_n, token) => {
    const errors = await errorsOf({ token, newPassword: GOOD_PW });
    expect(errors.token).toContain(INVALID_RESET_LINK);
  });

  it('rejects a non-string token with INVALID_RESET_LINK', async () => {
    const errors = await errorsOf({ token: 123, newPassword: GOOD_PW });
    expect(errors.token).toContain(INVALID_RESET_LINK);
  });

  it('gives one message per failed policy rule', async () => {
    const errors = await errorsOf({ token: TOKEN, newPassword: 'abcdefgh' });
    expect(errors.newPassword).toHaveLength(3); // uppercase, digit, symbol
    const all = await errorsOf({ token: TOKEN, newPassword: '' });
    expect(all.newPassword.length).toBeGreaterThanOrEqual(4);
  });
});

describe('ForgotPasswordDto', () => {
  it('trims and lowercases the email', async () => {
    const dto = plainToInstance(ForgotPasswordDto, { email: '  A@X.Test ' });
    expect(dto.email).toBe('a@x.test');
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects malformed and overlong emails', async () => {
    for (const email of ['nope', '', `${'a'.repeat(250)}@x.test`]) {
      const errors = await validate(
        plainToInstance(ForgotPasswordDto, { email }),
      );
      expect(errors).toHaveLength(1);
    }
  });
});
