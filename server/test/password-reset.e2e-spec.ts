/**
 * Forgot / reset password (feature 02a). Every test runs in a rolled-back
 * transaction on the dev DB with MailService replaced by a recording fake, so
 * nothing is persisted and no SMTP server is ever contacted.
 */
import { Logger, type INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { PasswordResetService } from '../src/auth/password-reset.service';
import { INVALID_RESET_LINK } from '../src/auth/auth.types';
import {
  cookieHeader,
  createTestApp,
  login,
  mkLoginUser,
  NEW_PASSWORD,
  parseSetCookies,
  TEST_PASSWORD,
  TestApp,
} from './helpers/app';
import { counts, disconnect, Tx, uid, withRollback } from './helpers/db';

type Body = {
  success: boolean;
  data?: unknown;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

const CLIENT_URL = (process.env.CLIENT_URL ?? '').replace(/\/+$/, '');
const sha256 = (v: string): string =>
  createHash('sha256').update(v).digest('hex');
const http = (app: INestApplication) => request(app.getHttpServer() as App);
const idle = (app: INestApplication) =>
  app.get(PasswordResetService).whenIdle();

async function inApp(
  fn: (app: TestApp, tx: Tx) => Promise<void>,
): Promise<void> {
  await withRollback(async (tx) => {
    const app = await createTestApp(tx);
    try {
      await fn(app, tx);
    } finally {
      await idle(app);
      await app.close();
    }
  });
}

const forgot = (app: INestApplication, email: string) =>
  http(app).post('/auth/forgot-password').send({ email });
const reset = (app: INestApplication, token: string, newPassword: string) =>
  http(app).post('/auth/reset-password').send({ token, newPassword });

function tokenFromMail(app: TestApp, index = -1): string {
  const msg = app.fakeMail.sent.at(index);
  const m = /#token=([A-Za-z0-9_-]{43})/.exec(msg?.text ?? '');
  if (!m) throw new Error('no reset link in mail');
  return m[1];
}

/** Requests a reset for the email and returns the raw token from the fake mail. */
async function requestToken(app: TestApp, email: string): Promise<string> {
  await forgot(app, email).expect(200);
  await idle(app);
  return tokenFromMail(app);
}

const randomToken = (): string =>
  Buffer.from(uid() + uid() + uid() + uid() + uid() + uid())
    .toString('base64url')
    .slice(0, 43)
    .padEnd(43, 'A');

describe('password reset (HTTP, rolled-back transaction on the dev DB)', () => {
  let before: Awaited<ReturnType<typeof counts>>;
  beforeAll(async () => {
    before = await counts();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    expect(await counts()).toEqual(before); // dev data untouched
    await disconnect();
  });

  describe('public access, no role dependence', () => {
    it('forgot and reset answer the same for anonymous and for every built-in role', () =>
      inApp(async (app, tx) => {
        const anonForgot = await forgot(app, `anon-${uid()}@x.test`).expect(
          200,
        );
        const anonReset = await reset(app, randomToken(), NEW_PASSWORD).expect(
          400,
        );
        for (const def of BUILT_IN_ROLES) {
          const u = await mkLoginUser(tx, { roleCode: def.code });
          const s = await login(app, u.email);
          const cookie = cookieHeader({ at: s.at, rt: s.rt });
          const f = await http(app)
            .post('/auth/forgot-password')
            .set('Cookie', cookie)
            .send({ email: `nobody-${uid()}@x.test` })
            .expect(200);
          expect(f.body).toEqual(anonForgot.body);
          const r = await http(app)
            .post('/auth/reset-password')
            .set('Cookie', cookie)
            .send({ token: randomToken(), newPassword: NEW_PASSWORD })
            .expect(400);
          expect(r.body).toEqual(anonReset.body);
        }
        expect(anonForgot.body).toEqual({ success: true, data: null });
      }));
  });

  it('1. known active email: 200, one token row, one mail, link matches hash', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const res = await forgot(app, u.email).expect(200);
      expect(res.body).toEqual({ success: true, data: null });
      expect(parseSetCookies(res).raw).toEqual({});
      await idle(app);

      const rows = await tx.passwordResetToken.findMany({
        where: { userId: u.id },
      });
      expect(rows).toHaveLength(1);
      const row = rows[0];
      expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.usedAt).toBeNull();
      expect(row.revokedAt).toBeNull();
      expect(row.companyId).toBe(u.companyId);
      const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
      expect(Math.abs(ttl - 30 * 60_000)).toBeLessThan(5000);

      expect(app.fakeMail.sent).toHaveLength(1);
      const msg = app.fakeMail.sent[0];
      expect(msg.to).toBe(u.email);
      expect(msg.subject).toBe('Reset your Vista CRM password');
      const link = new RegExp(
        `${CLIENT_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/reset-password#token=([A-Za-z0-9_-]{43})(?:\\s|$)`,
      ).exec(msg.text);
      expect(link).not.toBeNull();
      const raw = link![1];
      expect(sha256(raw)).toBe(row.tokenHash);
      expect(JSON.stringify(res.body)).not.toContain(raw);
      expect(JSON.stringify(rows)).not.toContain(raw);
    }));

  it('2. unknown email: byte-identical response, no row, no mail', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const known = await forgot(app, u.email).expect(200);
      await idle(app);
      const rowsBefore = await tx.passwordResetToken.count();
      const mailsBefore = app.fakeMail.sent.length;
      const unknown = await forgot(app, `ghost-${uid()}@x.test`).expect(200);
      await idle(app);
      expect(unknown.text).toBe(known.text);
      expect(unknown.status).toBe(known.status);
      expect(await tx.passwordResetToken.count()).toBe(rowsBefore);
      expect(app.fakeMail.sent).toHaveLength(mailsBefore);
    }));

  it('3. inactive user: identical response, no row, no mail', () =>
    inApp(async (app, tx) => {
      const active = await mkLoginUser(tx);
      const inactive = await mkLoginUser(tx, { extra: { isActive: false } });
      const a = await forgot(app, active.email).expect(200);
      await idle(app);
      app.fakeMail.sent.length = 0;
      const b = await forgot(app, inactive.email).expect(200);
      await idle(app);
      expect(b.text).toBe(a.text);
      expect(
        await tx.passwordResetToken.count({ where: { userId: inactive.id } }),
      ).toBe(0);
      expect(app.fakeMail.sent).toHaveLength(0);
    }));

  it('4. response does not wait for SMTP', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      let release!: () => void;
      app.fakeMail.gate = new Promise<void>((r) => (release = r));
      const t0 = Date.now();
      await forgot(app, u.email).expect(200);
      expect(Date.now() - t0).toBeLessThan(2000);
      expect(app.fakeMail.sent).toHaveLength(0);
      release();
      await idle(app);
      expect(app.fakeMail.sent).toHaveLength(1);
    }));

  it('5. SMTP failure: still 200, logged, token row kept', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const err = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      app.fakeMail.failWith = new Error('smtp down');
      const res = await forgot(app, u.email).expect(200);
      await idle(app);
      expect(res.body).toEqual({ success: true, data: null });
      const lines = err.mock.calls.map((c) => String(c[0]));
      expect(lines.some((l) => l.includes('[auth:forgotPassword]'))).toBe(true);
      expect(
        await tx.passwordResetToken.count({ where: { userId: u.id } }),
      ).toBe(1);
    }));

  it('6. SMTP unconfigured (dev): 200, no send, link logged via warn', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      app.fakeMail.configured = false;
      await forgot(app, u.email).expect(200);
      await idle(app);
      expect(app.fakeMail.sent).toHaveLength(0);
      const line = warn.mock.calls
        .map((c) => String(c[0]))
        .find((l) => l.includes('/reset-password#token='));
      expect(line).toBeDefined();
      const raw = /#token=([A-Za-z0-9_-]{43})/.exec(line!)![1];
      const row = await tx.passwordResetToken.findFirstOrThrow({
        where: { userId: u.id },
      });
      expect(row.tokenHash).toBe(sha256(raw));
    }));

  it('7. cooldown: second request inside 60s is silent; after 61s it supersedes', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      await forgot(app, u.email).expect(200);
      await idle(app);
      await forgot(app, u.email).expect(200);
      await idle(app);
      expect(
        await tx.passwordResetToken.count({ where: { userId: u.id } }),
      ).toBe(1);
      expect(app.fakeMail.sent).toHaveLength(1);

      const first = await tx.passwordResetToken.findFirstOrThrow({
        where: { userId: u.id },
      });
      await tx.passwordResetToken.update({
        where: { id: first.id },
        data: { createdAt: new Date(first.createdAt.getTime() - 61_000) },
      });
      await forgot(app, u.email).expect(200);
      await idle(app);
      const rows = await tx.passwordResetToken.findMany({
        where: { userId: u.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows).toHaveLength(2);
      expect(rows[0].revokedAt).not.toBeNull();
      expect(rows[1].revokedAt).toBeNull();
      expect(app.fakeMail.sent).toHaveLength(2);
      // the superseded link no longer works, the new one does
      await reset(app, tokenFromMail(app, 0), NEW_PASSWORD).expect(400);
      await reset(app, tokenFromMail(app, 1), NEW_PASSWORD).expect(200);
    }));

  it('8. reset success: revokes sessions and other tokens, swaps the password', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s1 = await login(app, u.email);
      await login(app, u.email);
      const token = await requestToken(app, u.email);
      const other = await tx.passwordResetToken.create({
        data: {
          companyId: u.companyId,
          userId: u.id,
          tokenHash: sha256(`other-${uid()}`),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });

      const res = await reset(app, token, NEW_PASSWORD).expect(200);
      expect(res.body).toEqual({ success: true, data: null });
      expect(res.headers['set-cookie']).toBeUndefined();

      const used = await tx.passwordResetToken.findUniqueOrThrow({
        where: { tokenHash: sha256(token) },
      });
      expect(used.usedAt).not.toBeNull();
      expect(used.revokedAt).toBeNull();
      const otherNow = await tx.passwordResetToken.findUniqueOrThrow({
        where: { id: other.id },
      });
      expect(otherNow.revokedAt).not.toBeNull();
      const sessions = await tx.refreshSession.findMany({
        where: { userId: u.id },
      });
      expect(sessions).toHaveLength(2);
      expect(sessions.every((x) => x.revokedAt !== null)).toBe(true);

      await http(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${s1.accessToken}`)
        .expect(401);
      await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s1.rt }))
        .send({})
        .expect(401);
      await http(app)
        .post('/auth/login')
        .send({ email: u.email, password: TEST_PASSWORD })
        .expect(401);
      await http(app)
        .post('/auth/login')
        .send({ email: u.email, password: NEW_PASSWORD })
        .expect(200);
    }));

  it('9. reuse: the same token again is 400 and the password is unchanged', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      await reset(app, token, NEW_PASSWORD).expect(200);
      const hash = (await tx.user.findUniqueOrThrow({ where: { id: u.id } }))
        .passwordHash;
      const res = await reset(app, token, 'Another-Pass-789$').expect(400);
      expect((res.body as Body).error).toBe(INVALID_RESET_LINK);
      expect(
        (await tx.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash,
      ).toBe(hash);
    }));

  it('10. expired token: 400, password unchanged, usedAt null', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      const hashBefore = (
        await tx.user.findUniqueOrThrow({ where: { id: u.id } })
      ).passwordHash;
      await tx.passwordResetToken.update({
        where: { tokenHash: sha256(token) },
        data: {
          createdAt: new Date(Date.now() - 2 * 3600_000),
          expiresAt: new Date(Date.now() - 3600_000),
        },
      });
      const res = await reset(app, token, NEW_PASSWORD).expect(400);
      expect((res.body as Body).error).toBe(INVALID_RESET_LINK);
      expect(
        (await tx.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash,
      ).toBe(hashBefore);
      expect(
        (
          await tx.passwordResetToken.findUniqueOrThrow({
            where: { tokenHash: sha256(token) },
          })
        ).usedAt,
      ).toBeNull();
    }));

  it('11. revoked, unknown, used and malformed tokens: 400 with the same error text', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const revoked = await requestToken(app, u.email);
      await tx.passwordResetToken.update({
        where: { tokenHash: sha256(revoked) },
        data: { revokedAt: new Date() },
      });
      const responses = [
        await reset(app, revoked, NEW_PASSWORD).expect(400),
        await reset(app, randomToken(), NEW_PASSWORD).expect(400),
        await reset(app, 'short', NEW_PASSWORD).expect(400),
        await reset(app, 'A'.repeat(42) + '+', NEW_PASSWORD).expect(400),
      ];
      for (const r of responses) {
        expect((r.body as Body).success).toBe(false);
        expect((r.body as Body).error).toBe(INVALID_RESET_LINK);
      }
      // well-formed unknown / revoked carry no fieldErrors
      expect((responses[0].body as Body).fieldErrors).toBeUndefined();
      expect((responses[1].body as Body).fieldErrors).toBeUndefined();
      expect((responses[2].body as Body).fieldErrors?.token).toBeDefined();
    }));

  it('12. inactive user with a valid token: 400 INVALID_RESET_LINK', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      await tx.user.update({ where: { id: u.id }, data: { isActive: false } });
      const res = await reset(app, token, NEW_PASSWORD).expect(400);
      expect((res.body as Body).error).toBe(INVALID_RESET_LINK);
    }));

  it('13. policy failure: lists each rule, token not consumed, compliant retry works', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      const res = await reset(app, token, 'abcdefgh').expect(400);
      const fe = (res.body as Body).fieldErrors?.newPassword ?? [];
      expect(fe).toEqual(
        expect.arrayContaining([
          'Password must contain an uppercase letter',
          'Password must contain a digit',
          'Password must contain a symbol',
        ]),
      );
      expect(fe).toHaveLength(3);
      expect(
        (
          await tx.passwordResetToken.findUniqueOrThrow({
            where: { tokenHash: sha256(token) },
          })
        ).usedAt,
      ).toBeNull();
      await reset(app, token, NEW_PASSWORD).expect(200);
    }));

  it('14. same as current password: 400 on newPassword, token not consumed', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      const res = await reset(app, token, TEST_PASSWORD).expect(400);
      expect((res.body as Body).fieldErrors?.newPassword).toEqual([
        'New password must be different from the current password',
      ]);
      expect(
        (
          await tx.passwordResetToken.findUniqueOrThrow({
            where: { tokenHash: sha256(token) },
          })
        ).usedAt,
      ).toBeNull();
      await reset(app, token, NEW_PASSWORD).expect(200);
    }));

  describe('15. rate limits', () => {
    it('forgot: 3 per ip+email, other emails unaffected', () =>
      inApp(async (app) => {
        for (let i = 0; i < 3; i++) await forgot(app, 'a@x.test').expect(200);
        const blocked = await forgot(app, ' A@X.test ').expect(429);
        expect(blocked.body).toMatchObject({ success: false });
        expect((blocked.body as Body).error).toMatch(
          /^Too many attempts\. Try again in \d+ seconds\.$/,
        );
        expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
        await forgot(app, 'b@x.test').expect(200);
        await forgot(app, 'c@x.test').expect(200);
      }));

    it('forgot: the 11th request across different emails is 429', () =>
      inApp(async (app) => {
        for (let i = 0; i < 10; i++) {
          await forgot(app, `e${i}@x.test`).expect(200);
        }
        const res = await forgot(app, 'e10@x.test').expect(429);
        expect(res.headers['retry-after']).toBeDefined();
      }));

    it('reset: 10 per ip, the 11th is 429', () =>
      inApp(async (app) => {
        for (let i = 0; i < 10; i++) {
          await reset(app, randomToken(), NEW_PASSWORD).expect(400);
        }
        const res = await reset(app, randomToken(), NEW_PASSWORD).expect(429);
        expect(res.headers['retry-after']).toBeDefined();
      }));

    it('cross-talk: forgot limits do not touch login, me, logout or password change', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        for (let i = 0; i < 3; i++) await forgot(app, 'a@x.test').expect(200);
        await forgot(app, 'a@x.test').expect(429);
        for (let i = 0; i < 12; i++) await forgot(app, `f${i}@x.test`);
        await forgot(app, 'zz@x.test').expect(429); // forgotIp exhausted too

        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: 'Wrong-Pass-1!' })
          .expect(401);
        for (let i = 0; i < 12; i++) {
          await http(app)
            .get('/auth/me')
            .set('Cookie', cookieHeader({ at: s.at }))
            .expect(200);
        }
        await http(app)
          .patch('/auth/password')
          .set('Cookie', cookieHeader({ at: s.at }))
          .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })
          .expect(200);
        // reset limit is separate from the forgot limit
        await reset(app, randomToken(), NEW_PASSWORD).expect(400);
        await http(app)
          .post('/auth/logout')
          .set('Cookie', cookieHeader({ rt: s.rt }))
          .send({})
          .expect(200);
      }));

    it('cross-talk: reset and login limits do not touch forgot', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        for (let i = 0; i < 10; i++) {
          await reset(app, randomToken(), NEW_PASSWORD).expect(400);
        }
        await reset(app, randomToken(), NEW_PASSWORD).expect(429);
        await forgot(app, 'fresh@x.test').expect(200);
        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: 'Wrong-Pass-1!' })
          .expect(401);

        // exhaust the login account throttle, forgot and reset stay available
        let last = 401;
        for (let i = 0; i < 6; i++) {
          last = (
            await http(app)
              .post('/auth/login')
              .send({ email: u.email, password: 'Wrong-Pass-1!' })
          ).status;
        }
        expect(last).toBe(429);
        await forgot(app, 'fresh2@x.test').expect(200);
      }));

    it('cross-talk: login limit does not touch reset', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        let last = 0;
        for (let i = 0; i < 6; i++) {
          last = (
            await http(app)
              .post('/auth/login')
              .send({ email: u.email, password: 'Wrong-Pass-1!' })
          ).status;
        }
        expect(last).toBe(429);
        await reset(app, randomToken(), NEW_PASSWORD).expect(400);
      }));
  });

  it('16. concurrent resets with one token: exactly one 200, one 400, one hash change', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const token = await requestToken(app, u.email);
      const [a, b] = await Promise.all([
        reset(app, token, NEW_PASSWORD),
        reset(app, token, NEW_PASSWORD),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 400]);
      const user = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
      expect(await bcrypt.compare(NEW_PASSWORD, user.passwordHash)).toBe(true);
      expect(await bcrypt.compare(TEST_PASSWORD, user.passwordHash)).toBe(
        false,
      );
      const used = await tx.passwordResetToken.count({
        where: { userId: u.id, usedAt: { not: null } },
      });
      expect(used).toBe(1);
    }));

  it('17. a password change on /auth/password revokes outstanding reset tokens', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const token = await requestToken(app, u.email);
      await http(app)
        .patch('/auth/password')
        .set('Cookie', cookieHeader({ at: s.at }))
        .send({
          currentPassword: TEST_PASSWORD,
          newPassword: 'Changed-Pass-321@',
        })
        .expect(200);
      const row = await tx.passwordResetToken.findUniqueOrThrow({
        where: { tokenHash: sha256(token) },
      });
      expect(row.revokedAt).not.toBeNull();
      const res = await reset(app, token, NEW_PASSWORD).expect(400);
      expect((res.body as Body).error).toBe(INVALID_RESET_LINK);
    }));

  it('18. validation: extra fields and bad emails are 400 with field messages', () =>
    inApp(async (app) => {
      const extraForgot = await http(app)
        .post('/auth/forgot-password')
        .send({ email: 'a@x.test', admin: true })
        .expect(400);
      expect((extraForgot.body as Body).success).toBe(false);
      const extraReset = await http(app)
        .post('/auth/reset-password')
        .send({ token: randomToken(), newPassword: NEW_PASSWORD, userId: 'x' })
        .expect(400);
      expect((extraReset.body as Body).success).toBe(false);
      for (const body of [{ email: 'not-an-email' }, {}]) {
        const res = await http(app)
          .post('/auth/forgot-password')
          .send(body)
          .expect(400);
        expect((res.body as Body).fieldErrors?.email?.length).toBeGreaterThan(
          0,
        );
      }
      const noPw = await http(app)
        .post('/auth/reset-password')
        .send({ token: randomToken() })
        .expect(400);
      expect(
        (noPw.body as Body).fieldErrors?.newPassword?.length,
      ).toBeGreaterThan(0);
    }));

  it('19. response hygiene: no hashes or raw tokens in any response', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const f = await forgot(app, u.email).expect(200);
      await idle(app);
      const token = tokenFromMail(app);
      const bad = await reset(app, token, 'abcdefgh').expect(400);
      const same = await reset(app, token, TEST_PASSWORD).expect(400);
      const ok = await reset(app, token, NEW_PASSWORD).expect(200);
      const again = await reset(app, token, NEW_PASSWORD).expect(400);
      for (const r of [f, bad, same, ok, again]) {
        const text = JSON.stringify(r.body) + JSON.stringify(r.headers);
        expect(text).not.toMatch(/tokenHash|passwordHash/);
        expect(text).not.toMatch(/\$2[aby]\$/);
        expect(text).not.toMatch(/\b[0-9a-f]{64}\b/);
        expect(text).not.toContain(token);
      }
      expect(await tx.user.count({ where: { id: u.id } })).toBe(1);
    }));
});
