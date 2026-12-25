import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SetUserPasswordDto } from './set-user-password.dto';

async function errorsOf(body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(SetUserPasswordDto, body));
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('SetUserPasswordDto', () => {
  it('accepts a compliant password', async () => {
    expect(await errorsOf({ newPassword: 'Abcdef1!' })).toEqual([]);
  });

  it('gives one message per failed rule', async () => {
    const messages = await errorsOf({ newPassword: 'abc' });
    expect(messages.length).toBeGreaterThan(1);
    expect(new Set(messages).size).toBe(messages.length);
  });

  it('rejects a non-string', async () => {
    expect((await errorsOf({ newPassword: 12345678 })).length).toBeGreaterThan(
      0,
    );
  });
});
