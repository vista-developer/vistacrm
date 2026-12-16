import 'reflect-metadata';
import { validate } from 'class-validator';
import { PASSWORD_RULE_MESSAGES } from '../password-policy';
import { MeetsPasswordPolicy } from './meets-password-policy.decorator';

class Sample {
  @MeetsPasswordPolicy()
  password!: string;
}

async function messages(password: string): Promise<string[]> {
  const s = new Sample();
  s.password = password;
  const errors = await validate(s);
  return errors.flatMap((e) => Object.values(e.constraints ?? {})).sort();
}

describe('@MeetsPasswordPolicy', () => {
  it('passes a compliant password', async () => {
    expect(await messages('Abcdef1!')).toEqual([]);
  });

  it('returns one message per failed rule', async () => {
    expect(await messages('abcdefgh')).toEqual(
      [
        PASSWORD_RULE_MESSAGES.uppercase,
        PASSWORD_RULE_MESSAGES.digit,
        PASSWORD_RULE_MESSAGES.symbol,
      ].sort(),
    );
  });

  it('returns minLength for a short password', async () => {
    expect(await messages('Ab1!')).toEqual([PASSWORD_RULE_MESSAGES.minLength]);
  });
});
