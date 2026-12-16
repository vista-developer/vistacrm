import { readSmtpConfig, validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/db',
  CLIENT_URL: 'http://localhost:3000/',
  JWT_ACCESS_SECRET: 's'.repeat(40),
};
const smtp = {
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '587',
  SMTP_FROM: 'Vista CRM <no-reply@example.test>',
};

function run(source: Record<string, string | undefined>): {
  config: ReturnType<typeof readSmtpConfig>;
  problems: string[];
} {
  const problems: string[] = [];
  const config = readSmtpConfig(source, problems);
  return { config, problems };
}

function messageOf(source: Record<string, string | undefined>): string {
  try {
    validateEnv({ ...base, ...source });
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('expected validateEnv to throw');
}

describe('readSmtpConfig', () => {
  it('returns null with no problems when everything is unset in dev', () => {
    expect(run({})).toEqual({ config: null, problems: [] });
    expect(run({ NODE_ENV: 'development' })).toEqual({
      config: null,
      problems: [],
    });
    expect(validateEnv({ ...base }).smtp).toBeNull();
  });

  it('treats blank values as unset', () => {
    expect(run({ SMTP_HOST: '  ', SMTP_PORT: '', SMTP_FROM: ' ' })).toEqual({
      config: null,
      problems: [],
    });
  });

  it('fails in production when unset, naming SMTP_HOST', () => {
    const { config, problems } = run({ NODE_ENV: 'production' });
    expect(config).toBeNull();
    expect(problems.join(' ')).toContain('SMTP_HOST');
    expect(messageOf({ NODE_ENV: 'production' })).toContain('SMTP_HOST');
  });

  it('requires host, port and from together', () => {
    const { config, problems } = run({ SMTP_HOST: 'smtp.example.test' });
    expect(config).toBeNull();
    expect(problems.join(' ')).toContain('must be set together');
    expect(messageOf({ SMTP_HOST: 'smtp.example.test' })).toContain(
      'must be set together',
    );
  });

  it.each(['0', '70000', 'abc', '-1', '58.7'])(
    'rejects SMTP_PORT=%s',
    (port) => {
      const { config, problems } = run({ ...smtp, SMTP_PORT: port });
      expect(config).toBeNull();
      expect(problems.join(' ')).toContain('SMTP_PORT');
      expect(messageOf({ ...smtp, SMTP_PORT: port })).toContain('SMTP_PORT');
    },
  );

  it('rejects SMTP_USER without SMTP_PASS and the reverse', () => {
    expect(run({ ...smtp, SMTP_USER: 'u' }).problems.join(' ')).toContain(
      'SMTP_USER and SMTP_PASS must be set together',
    );
    expect(run({ ...smtp, SMTP_PASS: 'p' }).problems.join(' ')).toContain(
      'SMTP_USER and SMTP_PASS must be set together',
    );
  });

  it('derives secure from the port: 465 true, 587 and 25 false', () => {
    expect(run({ ...smtp, SMTP_PORT: '465' }).config?.secure).toBe(true);
    expect(run({ ...smtp, SMTP_PORT: '587' }).config?.secure).toBe(false);
    expect(run({ ...smtp, SMTP_PORT: '25' }).config?.secure).toBe(false);
  });

  it('returns auth null for an unauthenticated relay and a pair when both set', () => {
    expect(run(smtp).config).toEqual({
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      auth: null,
      from: 'Vista CRM <no-reply@example.test>',
    });
    expect(
      run({ ...smtp, SMTP_USER: 'u', SMTP_PASS: 'p' }).config?.auth,
    ).toEqual({ user: 'u', pass: 'p' });
  });

  it('never leaks SMTP_PASS (or other values) into error messages', () => {
    const secret = 'sup3r-s3cret-pass-value';
    const cases = [
      { ...smtp, SMTP_PASS: secret },
      { ...smtp, SMTP_PORT: 'abc', SMTP_USER: 'u', SMTP_PASS: secret },
      { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'u', SMTP_PASS: secret },
      { NODE_ENV: 'production', SMTP_PASS: secret },
    ];
    for (const c of cases) {
      const msg = messageOf(c);
      expect(msg).not.toContain(secret);
      expect(msg).not.toContain('smtp.example.test');
    }
  });

  it('validateEnv exposes smtp and trims clientUrl', () => {
    const env = validateEnv({ ...base, ...smtp });
    expect(env.smtp?.port).toBe(587);
    expect(env.clientUrl).toBe('http://localhost:3000');
  });
});
