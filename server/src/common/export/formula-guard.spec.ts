import { guardFormula, unguardFormula } from './formula-guard';

describe('guardFormula', () => {
  it.each(['=SUM(A1)', '+cmd', '-cmd', '@name', '\tx', '\rx'])(
    'prefixes %j with a quote',
    (text) => {
      expect(guardFormula(text)).toBe(`'${text}`);
    },
  );

  it.each(['+971 50 123 4567', '-12.5', '+971 (4) 123-4', 'Hello', '', 'a=b'])(
    'leaves %j as it is',
    (text) => {
      expect(guardFormula(text)).toBe(text);
    },
  );
});

describe('unguardFormula', () => {
  it.each(['=SUM(A1)', '+cmd', '-cmd', '@name', '\tx', '\rx'])(
    'undoes guardFormula for %j',
    (text) => {
      expect(unguardFormula(guardFormula(text))).toBe(text);
    },
  );

  it.each(["'hello", "'", "''=x", 'plain', ''])(
    'leaves %j as it is',
    (text) => {
      expect(unguardFormula(text)).toBe(text);
    },
  );
});
