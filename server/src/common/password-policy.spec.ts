import { checkPasswordPolicy } from './password-policy';

describe('checkPasswordPolicy', () => {
  it('accepts exactly 8 chars with all classes, rejects 7', () => {
    expect(checkPasswordPolicy('Abcdef1!')).toEqual([]);
    expect(checkPasswordPolicy('Abcde1!')).toEqual(['minLength']);
  });

  it.each([
    ['uppercase', 'abcdefg1!'],
    ['lowercase', 'ABCDEFG1!'],
    ['digit', 'Abcdefgh!'],
    ['symbol', 'Abcdefg1'],
  ])('fails only the %s rule', (rule, pw) => {
    expect(checkPasswordPolicy(pw)).toEqual([rule]);
  });

  it('allows 72 ASCII chars and rejects 73', () => {
    const base = 'Aa1!';
    expect(checkPasswordPolicy(base + 'x'.repeat(68))).toEqual([]);
    expect(checkPasswordPolicy(base + 'x'.repeat(69))).toEqual(['maxBytes']);
  });

  it('measures bytes, not characters, for multibyte input', () => {
    const pw = 'Aa1!' + 'é'.repeat(40); // 44 chars, 84 bytes
    expect(checkPasswordPolicy(pw)).toEqual(['maxBytes']);
  });

  it('counts a space as a symbol', () => {
    expect(checkPasswordPolicy('Abcdefg1 ')).toEqual([]);
  });

  it('counts non-ASCII upper and lower letters', () => {
    expect(checkPasswordPolicy('Ä1!ääääää')).toEqual([]);
    expect(checkPasswordPolicy('ß1!ÄÄÄÄÄ')).toEqual([]);
    expect(checkPasswordPolicy('ä1!ßßßßß')).toEqual(['uppercase']);
  });

  it('reports every failed rule for a weak password', () => {
    expect(checkPasswordPolicy('abcdefgh')).toEqual([
      'uppercase',
      'digit',
      'symbol',
    ]);
  });
});
