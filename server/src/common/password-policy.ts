import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from './constants';

export type PasswordRule =
  'minLength' | 'maxBytes' | 'uppercase' | 'lowercase' | 'digit' | 'symbol';

export const PASSWORD_RULE_MESSAGES: Record<PasswordRule, string> = {
  minLength: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  maxBytes: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  uppercase: 'Password must contain an uppercase letter',
  lowercase: 'Password must contain a lowercase letter',
  digit: 'Password must contain a digit',
  symbol: 'Password must contain a symbol',
};

/** Returns the failed rules; an empty array means the password is valid. */
export function checkPasswordPolicy(password: string): PasswordRule[] {
  const failed: PasswordRule[] = [];
  if ([...password].length < PASSWORD_MIN_LENGTH) failed.push('minLength');
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    failed.push('maxBytes');
  }
  if (!/\p{Lu}/u.test(password)) failed.push('uppercase');
  if (!/\p{Ll}/u.test(password)) failed.push('lowercase');
  if (!/\p{Nd}/u.test(password)) failed.push('digit');
  if (!/[^\p{L}\p{N}]/u.test(password)) failed.push('symbol');
  return failed;
}
