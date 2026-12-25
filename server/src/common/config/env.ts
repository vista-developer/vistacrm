import { hkdfSync } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { parseEncryptionKey } from '../crypto/secret-box';

export type SmtpConfig = {
  host: string;
  port: number;
  /** Implicit TLS; true only for port 465. */
  secure: boolean;
  auth: { user: string; pass: string } | null;
  from: string;
};

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  /** From the key prefix: a test key never moves real money. */
  mode: 'TEST' | 'LIVE';
};

/** Meta lead ads (plan 28, 5.16): all five variables, or the integration is off. */
export type MetaConfig = {
  appId: string;
  appSecret: string;
  loginConfigId: string;
  webhookVerifyToken: string;
  /** 32 bytes; also used by later integrations that store access keys. */
  encryptionKey: Buffer;
};

/** Browser push (plan 28c, 5.12): all three VAPID variables, or push is off. */
export type VapidConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type Env = {
  smtp: SmtpConfig | null;
  databaseUrl: string;
  clientUrl: string;
  jwtAccessSecret: string;
  /** Signs the online quotation links (plan 19b, 5.1). */
  linkSecret: string;
  /** Null: online payment is off (plan 19b, 5.12). */
  stripe: StripeConfig | null;
  /** Null: the Meta integration is off (plan 28, 5.16). */
  meta: MetaConfig | null;
  /** Null: browser push is off (plan 28c, 5.12). */
  push: VapidConfig | null;
  trustProxyHops: number;
  port: number;
  /** Absolute folder for private uploads. */
  storagePath: string;
};

const DEFAULT_PORT = 4000;
const MIN_JWT_SECRET_LENGTH = 32;

function isBlank(value: string | undefined): value is undefined {
  return value === undefined || value.trim() === '';
}

const SMTP_IMPLICIT_TLS_PORT = 465;
const MAX_PORT = 65535;

/**
 * Reads SMTP_* variables. Pushes problems (naming variables, never values) and
 * returns null when SMTP is unset or invalid.
 */
export function readSmtpConfig(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): SmtpConfig | null {
  const host = source.SMTP_HOST;
  const rawPort = source.SMTP_PORT;
  const from = source.SMTP_FROM;
  const user = source.SMTP_USER;
  const pass = source.SMTP_PASS;
  const isProduction = source.NODE_ENV === 'production';

  const anyCore = !isBlank(host) || !isBlank(rawPort) || !isBlank(from);
  const anyAuth = !isBlank(user) || !isBlank(pass);

  if (!anyCore && !anyAuth) {
    if (isProduction) {
      problems.push(
        'SMTP_HOST, SMTP_PORT and SMTP_FROM are required in production',
      );
    }
    return null;
  }

  const before = problems.length;
  if (isBlank(host) || isBlank(rawPort) || isBlank(from)) {
    problems.push('SMTP_HOST, SMTP_PORT and SMTP_FROM must be set together');
  }
  if (isBlank(user) !== isBlank(pass)) {
    problems.push('SMTP_USER and SMTP_PASS must be set together');
  }

  let port = 0;
  if (!isBlank(rawPort)) {
    const trimmed = rawPort.trim();
    port = /^\d+$/.test(trimmed) ? Number(trimmed) : 0;
    if (port < 1 || port > MAX_PORT) {
      problems.push('SMTP_PORT must be an integer between 1 and 65535');
    }
  }

  if (problems.length > before) return null;

  return {
    host: (host as string).trim(),
    port,
    secure: port === SMTP_IMPLICIT_TLS_PORT,
    auth: isBlank(user) ? null : { user: user, pass: pass as string },
    from: (from as string).trim(),
  };
}

const MIN_LINK_SECRET_LENGTH = 32;

/**
 * The key that signs quotation links. 32 characters or more and required in
 * production. Elsewhere, when unset, it is derived from the access secret with
 * HKDF so a local setup needs no change. Problems name the variable only.
 */
export function readLinkSecret(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): string | null {
  const raw = source.LINK_SECRET;
  if (!isBlank(raw)) {
    if (raw.length < MIN_LINK_SECRET_LENGTH) {
      problems.push(
        `LINK_SECRET must be at least ${MIN_LINK_SECRET_LENGTH} characters`,
      );
      return null;
    }
    return raw;
  }
  if (source.NODE_ENV === 'production') {
    problems.push('LINK_SECRET is required in production');
    return null;
  }
  const base = source.JWT_ACCESS_SECRET;
  if (isBlank(base) || base.length < MIN_JWT_SECRET_LENGTH) return null;
  return Buffer.from(
    hkdfSync('sha256', base, '', 'quotation-link', 32),
  ).toString('hex');
}

const STRIPE_KEY_PATTERN = /^(?:sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/;
const STRIPE_WEBHOOK_PATTERN = /^whsec_[A-Za-z0-9+/=_-]{8,}$/;

/**
 * Both Stripe values or neither (plan 19b, 5.12). A live key needs
 * NODE_ENV=production. Problems name the variable and never its value.
 */
export function readStripeConfig(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): StripeConfig | null {
  const key = source.STRIPE_SECRET_KEY;
  const secret = source.STRIPE_WEBHOOK_SECRET;
  if (isBlank(key) && isBlank(secret)) return null;
  if (isBlank(key) || isBlank(secret)) {
    problems.push(
      'STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must be set together',
    );
    return null;
  }
  const before = problems.length;
  const match = STRIPE_KEY_PATTERN.exec(key.trim());
  if (match === null) {
    problems.push(
      'STRIPE_SECRET_KEY must be a Stripe secret or restricted key',
    );
  }
  if (!STRIPE_WEBHOOK_PATTERN.test(secret.trim())) {
    problems.push('STRIPE_WEBHOOK_SECRET must be a Stripe signing secret');
  }
  const mode = match?.[1] === 'live' ? 'LIVE' : 'TEST';
  if (match !== null && mode === 'LIVE' && source.NODE_ENV !== 'production') {
    problems.push('STRIPE_SECRET_KEY: a live key needs NODE_ENV=production');
  }
  if (problems.length > before) return null;
  return { secretKey: key.trim(), webhookSecret: secret.trim(), mode };
}

const META_VARIABLES = [
  'META_APP_ID',
  'META_APP_SECRET',
  'META_LOGIN_CONFIG_ID',
  'META_WEBHOOK_VERIFY_TOKEN',
  'INTEGRATIONS_ENCRYPTION_KEY',
] as const;

/**
 * The five Meta variables together or none (plan 28, 5.16). Problems name the
 * variable and never its value.
 */
export function readMetaConfig(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): MetaConfig | null {
  const set = META_VARIABLES.filter((name) => !isBlank(source[name]));
  if (set.length === 0) return null;
  if (set.length < META_VARIABLES.length) {
    problems.push(
      'META_APP_ID, META_APP_SECRET, META_LOGIN_CONFIG_ID, META_WEBHOOK_VERIFY_TOKEN and INTEGRATIONS_ENCRYPTION_KEY must be set together',
    );
    return null;
  }
  const before = problems.length;
  const appId = (source.META_APP_ID as string).trim();
  const appSecret = (source.META_APP_SECRET as string).trim();
  const loginConfigId = (source.META_LOGIN_CONFIG_ID as string).trim();
  const verifyToken = (source.META_WEBHOOK_VERIFY_TOKEN as string).trim();
  if (!/^\d+$/.test(appId)) problems.push('META_APP_ID must be digits');
  if (!/^[0-9a-fA-F]{32}$/.test(appSecret)) {
    problems.push('META_APP_SECRET must be 32 hex characters');
  }
  if (!/^\d+$/.test(loginConfigId)) {
    problems.push('META_LOGIN_CONFIG_ID must be digits');
  }
  if (verifyToken.length < 16 || verifyToken.length > 200) {
    problems.push('META_WEBHOOK_VERIFY_TOKEN must be 16 to 200 characters');
  }
  const encryptionKey = parseEncryptionKey(
    source.INTEGRATIONS_ENCRYPTION_KEY as string,
  );
  if (encryptionKey === null) {
    problems.push('INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes, base64');
  }
  if (problems.length > before || encryptionKey === null) return null;
  return {
    appId,
    appSecret,
    loginConfigId,
    webhookVerifyToken: verifyToken,
    encryptionKey,
  };
}

const VAPID_VARIABLES = [
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
] as const;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const VAPID_PUBLIC_BYTES = 65;
const VAPID_PRIVATE_BYTES = 32;
const UNCOMPRESSED_POINT_PREFIX = 0x04;
const VAPID_SUBJECT_MAX_LENGTH = 500;

function decodeBase64Url(value: string): Buffer | null {
  if (!BASE64URL.test(value)) return null;
  return Buffer.from(value, 'base64url');
}

/**
 * The three VAPID variables together or none (plan 28c, 5.12). Problems name
 * the variable and never its value.
 */
export function readPushConfig(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): VapidConfig | null {
  const set = VAPID_VARIABLES.filter((name) => !isBlank(source[name]));
  if (set.length === 0) return null;
  if (set.length < VAPID_VARIABLES.length) {
    problems.push(
      'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set together',
    );
    return null;
  }
  const before = problems.length;
  const publicKey = (source.VAPID_PUBLIC_KEY as string).trim();
  const privateKey = (source.VAPID_PRIVATE_KEY as string).trim();
  const subject = (source.VAPID_SUBJECT as string).trim();
  const publicBytes = decodeBase64Url(publicKey);
  if (
    publicBytes === null ||
    publicBytes.length !== VAPID_PUBLIC_BYTES ||
    publicBytes[0] !== UNCOMPRESSED_POINT_PREFIX
  ) {
    problems.push('VAPID_PUBLIC_KEY must be a base64url VAPID public key');
  }
  const privateBytes = decodeBase64Url(privateKey);
  if (privateBytes === null || privateBytes.length !== VAPID_PRIVATE_BYTES) {
    problems.push('VAPID_PRIVATE_KEY must be a base64url VAPID private key');
  }
  const mail = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject);
  const link = /^https:\/\/[^\s/]+(?:\/\S*)?$/.test(subject);
  if ((!mail && !link) || subject.length > VAPID_SUBJECT_MAX_LENGTH) {
    problems.push('VAPID_SUBJECT must be mailto:<email> or an https:// URL');
  }
  if (problems.length > before) return null;
  return { publicKey, privateKey, subject };
}

const DEFAULT_STORAGE_FOLDER = 'private-uploads';

/**
 * Folder for private uploads. Required and absolute in production. Elsewhere
 * it defaults to `private-uploads` in the server folder, and a relative value
 * is read from there. Pushes problems and returns null when it is unusable.
 */
export function readStoragePath(
  source: Record<string, string | undefined>,
  problems: string[] = [],
): string | null {
  const raw = source.STORAGE_PATH;
  const isProduction = source.NODE_ENV === 'production';
  if (isBlank(raw)) {
    if (isProduction) {
      problems.push('STORAGE_PATH is required in production');
      return null;
    }
    return resolve(process.cwd(), DEFAULT_STORAGE_FOLDER);
  }
  const trimmed = raw.trim();
  if (isProduction && !isAbsolute(trimmed)) {
    problems.push('STORAGE_PATH must be an absolute path in production');
    return null;
  }
  return resolve(process.cwd(), trimmed);
}

/**
 * Validates required environment variables at startup. Error messages name the
 * variable and never include its value.
 */
export function validateEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const problems: string[] = [];

  const databaseUrl = source.DATABASE_URL;
  if (isBlank(databaseUrl)) problems.push('DATABASE_URL is required');

  const clientUrl = source.CLIENT_URL;
  if (isBlank(clientUrl)) problems.push('CLIENT_URL is required');

  const jwtAccessSecret = source.JWT_ACCESS_SECRET;
  if (isBlank(jwtAccessSecret)) {
    problems.push('JWT_ACCESS_SECRET is required');
  } else if (jwtAccessSecret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(
      `JWT_ACCESS_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
    );
  }

  let trustProxyHops = 0;
  const rawHops = source.TRUST_PROXY_HOPS;
  if (rawHops !== undefined && rawHops.trim() !== '') {
    if (!/^\d+$/.test(rawHops.trim())) {
      problems.push('TRUST_PROXY_HOPS must be an integer >= 0');
    } else {
      trustProxyHops = Number(rawHops.trim());
    }
  }

  let port = DEFAULT_PORT;
  const rawPort = source.PORT;
  if (rawPort !== undefined && rawPort.trim() !== '') {
    const parsed = Number(rawPort.trim());
    if (!/^\d+$/.test(rawPort.trim()) || parsed < 1) {
      problems.push('PORT must be a positive integer');
    } else {
      port = parsed;
    }
  }

  const smtp = readSmtpConfig(source, problems);
  const storagePath = readStoragePath(source, problems);
  const linkSecret = readLinkSecret(source, problems);
  const stripe = readStripeConfig(source, problems);
  const meta = readMetaConfig(source, problems);
  const push = readPushConfig(source, problems);

  if (problems.length > 0) {
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }

  return {
    smtp,
    databaseUrl: databaseUrl as string,
    clientUrl: (clientUrl as string).trim().replace(/\/+$/, ''),
    jwtAccessSecret: jwtAccessSecret as string,
    linkSecret: linkSecret as string,
    stripe,
    meta,
    push,
    trustProxyHops,
    port,
    storagePath: storagePath as string,
  };
}
