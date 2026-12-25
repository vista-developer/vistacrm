import { resolve } from 'node:path';
import { validateEnv } from './env';

const good = {
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/db',
  CLIENT_URL: 'http://localhost:3000',
  JWT_ACCESS_SECRET: 's'.repeat(40),
};

function messageOf(source: Record<string, string | undefined>): string {
  try {
    validateEnv(source);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('expected validateEnv to throw');
}

describe('validateEnv', () => {
  it('defaults private storage in development and requires an absolute path in production', () => {
    expect(validateEnv(good).storagePath).toBe(resolve('private-uploads'));
    expect(validateEnv({ ...good, STORAGE_PATH: 'uploads' }).storagePath).toBe(
      resolve('uploads'),
    );
    expect(
      messageOf({
        ...good,
        NODE_ENV: 'production',
        LINK_SECRET: 'k'.repeat(32),
      }),
    ).toContain('STORAGE_PATH is required in production');
    expect(
      messageOf({
        ...good,
        NODE_ENV: 'production',
        LINK_SECRET: 'k'.repeat(32),
        STORAGE_PATH: 'uploads',
      }),
    ).toContain('STORAGE_PATH must be an absolute path');
    expect(
      validateEnv({
        ...good,
        NODE_ENV: 'production',
        LINK_SECRET: 'k'.repeat(32),
        SMTP_HOST: 'localhost',
        SMTP_PORT: '25',
        SMTP_FROM: 'dev@example.test',
        STORAGE_PATH: resolve('uploads'),
      }).storagePath,
    ).toBe(resolve('uploads'));
  });

  describe('LINK_SECRET', () => {
    it('is derived from the access secret outside production and is stable', () => {
      const first = validateEnv(good).linkSecret;
      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(validateEnv(good).linkSecret).toBe(first);
      expect(first).not.toContain(good.JWT_ACCESS_SECRET);
      expect(
        validateEnv({ ...good, JWT_ACCESS_SECRET: 't'.repeat(40) }).linkSecret,
      ).not.toBe(first);
    });

    it('uses the variable when it is set', () => {
      expect(
        validateEnv({ ...good, LINK_SECRET: 'k'.repeat(32) }).linkSecret,
      ).toBe('k'.repeat(32));
    });

    it('is required in production and must be long enough, naming the variable only', () => {
      const production = { ...good, NODE_ENV: 'production' };
      expect(messageOf(production)).toContain('LINK_SECRET is required');
      const short = messageOf({ ...production, LINK_SECRET: 'tooshortvalue' });
      expect(short).toContain('LINK_SECRET must be at least 32');
      expect(short).not.toContain('tooshortvalue');
      expect(messageOf({ ...good, LINK_SECRET: 'tooshortvalue' })).toContain(
        'LINK_SECRET must be at least 32',
      );
    });
  });

  describe('Stripe', () => {
    const KEY = 'sk_test_' + 'a'.repeat(24);
    const SECRET = 'whsec_' + 'b'.repeat(24);

    it('is off when neither value is set', () => {
      expect(validateEnv(good).stripe).toBeNull();
    });

    it('reads the mode from the key prefix', () => {
      expect(
        validateEnv({
          ...good,
          STRIPE_SECRET_KEY: KEY,
          STRIPE_WEBHOOK_SECRET: SECRET,
        }).stripe,
      ).toEqual({ secretKey: KEY, webhookSecret: SECRET, mode: 'TEST' });
      const live = validateEnv({
        ...good,
        NODE_ENV: 'production',
        LINK_SECRET: 'k'.repeat(32),
        STORAGE_PATH: resolve('uploads'),
        SMTP_HOST: 'localhost',
        SMTP_PORT: '25',
        SMTP_FROM: 'dev@example.test',
        STRIPE_SECRET_KEY: 'rk_live_' + 'c'.repeat(24),
        STRIPE_WEBHOOK_SECRET: SECRET,
      });
      expect(live.stripe?.mode).toBe('LIVE');
    });

    it('needs both values together', () => {
      expect(messageOf({ ...good, STRIPE_SECRET_KEY: KEY })).toContain(
        'STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must be set together',
      );
      expect(messageOf({ ...good, STRIPE_WEBHOOK_SECRET: SECRET })).toContain(
        'must be set together',
      );
    });

    it('refuses a live key outside production', () => {
      const msg = messageOf({
        ...good,
        STRIPE_SECRET_KEY: 'sk_live_' + 'd'.repeat(24),
        STRIPE_WEBHOOK_SECRET: SECRET,
      });
      expect(msg).toContain('a live key needs NODE_ENV=production');
    });

    it('names the variable and never prints a value', () => {
      const msg = messageOf({
        ...good,
        STRIPE_SECRET_KEY: 'not-a-key-value-123',
        STRIPE_WEBHOOK_SECRET: 'not-a-secret-value-456',
      });
      expect(msg).toContain('STRIPE_SECRET_KEY must be a Stripe');
      expect(msg).toContain('STRIPE_WEBHOOK_SECRET must be a Stripe');
      expect(msg).not.toContain('not-a-key-value-123');
      expect(msg).not.toContain('not-a-secret-value-456');
      const live = messageOf({
        ...good,
        STRIPE_SECRET_KEY: 'sk_live_' + 'e'.repeat(24),
        STRIPE_WEBHOOK_SECRET: SECRET,
      });
      expect(live).not.toContain('e'.repeat(24));
    });
  });

  it('accepts a valid environment', () => {
    const env = validateEnv({ ...good, TRUST_PROXY_HOPS: '1', PORT: '4000' });
    expect(env.trustProxyHops).toBe(1);
    expect(env.port).toBe(4000);
  });

  it('names a missing JWT_ACCESS_SECRET', () => {
    expect(messageOf({ ...good, JWT_ACCESS_SECRET: undefined })).toContain(
      'JWT_ACCESS_SECRET',
    );
  });

  it('names a short secret without echoing its value', () => {
    const msg = messageOf({ ...good, JWT_ACCESS_SECRET: 'shortsecret' });
    expect(msg).toContain('JWT_ACCESS_SECRET');
    expect(msg).not.toContain('shortsecret');
  });

  it('rejects a negative TRUST_PROXY_HOPS by name', () => {
    const msg = messageOf({ ...good, TRUST_PROXY_HOPS: '-1' });
    expect(msg).toContain('TRUST_PROXY_HOPS');
    expect(msg).not.toContain('-1');
  });

  it('names missing DATABASE_URL and CLIENT_URL', () => {
    const msg = messageOf({ JWT_ACCESS_SECRET: good.JWT_ACCESS_SECRET });
    expect(msg).toContain('DATABASE_URL');
    expect(msg).toContain('CLIENT_URL');
  });

  it('defaults PORT to 4000 when unset or blank', () => {
    expect(validateEnv({ ...good }).port).toBe(4000);
    expect(validateEnv({ ...good, PORT: '  ' }).port).toBe(4000);
  });

  it.each(['abc', '0', '-5', '3.5', '80x'])(
    'rejects PORT=%s without echoing the value',
    (value) => {
      const msg = messageOf({ ...good, PORT: value });
      expect(msg).toContain('PORT must be a positive integer');
      expect(msg).not.toContain(`PORT=${value}`);
      expect(msg.replace('PORT must be a positive integer', '')).not.toContain(
        value,
      );
    },
  );

  describe('Meta', () => {
    const meta = {
      META_APP_ID: '1234567890',
      META_APP_SECRET: 'a'.repeat(32),
      META_LOGIN_CONFIG_ID: '99887766',
      META_WEBHOOK_VERIFY_TOKEN: 'v'.repeat(24),
      INTEGRATIONS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    };

    it('is off when none is set', () => {
      expect(validateEnv(good).meta).toBeNull();
    });

    it('reads all five', () => {
      const read = validateEnv({ ...good, ...meta }).meta;
      expect(read?.appId).toBe('1234567890');
      expect(read?.encryptionKey.length).toBe(32);
    });

    it('needs all five together', () => {
      expect(messageOf({ ...good, META_APP_ID: meta.META_APP_ID })).toContain(
        'must be set together',
      );
    });

    it('names the variable and never the value', () => {
      const msg = messageOf({
        ...good,
        ...meta,
        INTEGRATIONS_ENCRYPTION_KEY: Buffer.alloc(16, 1).toString('base64'),
        META_APP_SECRET: 'z'.repeat(31),
      });
      expect(msg).toContain('INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes');
      expect(msg).toContain('META_APP_SECRET must be 32 hex');
      expect(msg).not.toContain('zzzz');
      expect(msg).not.toContain(Buffer.alloc(16, 1).toString('base64'));
    });
  });

  describe('Browser push (VAPID)', () => {
    const publicKey = Buffer.concat([
      Buffer.from([0x04]),
      Buffer.alloc(64, 9),
    ]).toString('base64url');
    const privateKey = Buffer.alloc(32, 5).toString('base64url');
    const vapid = {
      VAPID_PUBLIC_KEY: publicKey,
      VAPID_PRIVATE_KEY: privateKey,
      VAPID_SUBJECT: 'mailto:admin@example.com',
    };

    it('is off when none is set', () => {
      expect(validateEnv(good).push).toBeNull();
    });

    it('reads all three, with a mailto or https subject', () => {
      expect(validateEnv({ ...good, ...vapid }).push?.publicKey).toBe(
        publicKey,
      );
      expect(
        validateEnv({ ...good, ...vapid, VAPID_SUBJECT: 'https://x.example' })
          .push?.subject,
      ).toBe('https://x.example');
    });

    it('needs all three together', () => {
      expect(
        messageOf({ ...good, VAPID_PUBLIC_KEY: vapid.VAPID_PUBLIC_KEY }),
      ).toContain('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT');
      expect(
        messageOf({
          ...good,
          VAPID_PUBLIC_KEY: vapid.VAPID_PUBLIC_KEY,
          VAPID_SUBJECT: vapid.VAPID_SUBJECT,
        }),
      ).toContain('must be set together');
    });

    it('rejects a bad key length, first byte or subject, naming only the variable', () => {
      const shortKey = Buffer.alloc(40, 1).toString('base64url');
      const wrongByte = Buffer.alloc(65, 7).toString('base64url');
      const msg = messageOf({
        ...good,
        VAPID_PUBLIC_KEY: wrongByte,
        VAPID_PRIVATE_KEY: shortKey,
        VAPID_SUBJECT: 'admin@example.com',
      });
      expect(msg).toContain('VAPID_PUBLIC_KEY must be');
      expect(msg).toContain('VAPID_PRIVATE_KEY must be');
      expect(msg).toContain('VAPID_SUBJECT must be');
      expect(msg).not.toContain(wrongByte);
      expect(msg).not.toContain(shortKey);
      expect(msg).not.toContain('admin@example.com');
    });
  });

  it('strips trailing slashes from CLIENT_URL', () => {
    expect(
      validateEnv({ ...good, CLIENT_URL: 'http://localhost:3000///' })
        .clientUrl,
    ).toBe('http://localhost:3000');
  });
});
