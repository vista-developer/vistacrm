/**
 * NOTE: the before/after row-count check in afterAll compares the real dev DB.
 * It can flake if the developer's own dev server writes sessions (e.g. a manual
 * login) while this suite runs; nothing in these tests persists.
 */
import { Logger, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { TokenService } from '../src/auth/token.service';
import {
  cookieHeader,
  createTestApp,
  login,
  mkLoginUser,
  mkLoginUserIn,
  NEW_PASSWORD,
  parseSetCookies,
  Session,
  TEST_PASSWORD,
  txStats,
} from './helpers/app';
import { counts, disconnect, mkCompany, Tx, withRollback } from './helpers/db';

type Body = {
  success: boolean;
  data?: Record<string, unknown> | null;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

const http = (app: INestApplication) => request(app.getHttpServer() as App);

/** Fresh Nest app (fresh throttler store) per test, inside a rolled-back tx. */
async function inApp(
  fn: (app: INestApplication, tx: Tx) => Promise<void>,
): Promise<void> {
  await withRollback(async (tx) => {
    const app = await createTestApp(tx);
    try {
      await fn(app, tx);
    } finally {
      await app.close();
    }
  });
}

function me(app: INestApplication, cookies: { at?: string; rt?: string }) {
  return http(app).get('/auth/me').set('Cookie', cookieHeader(cookies));
}

function expectNoSecrets(res: request.Response, ...secrets: string[]): void {
  const text = JSON.stringify(res.body);
  expect(text).not.toMatch(/passwordHash|tokenHash/);
  expect(text).not.toMatch(/\$2[aby]\$/); // bcrypt hash
  expect(text).not.toMatch(/\b[0-9a-f]{64}\b/); // sha-256 tokenHash
  for (const s of secrets) expect(text).not.toContain(s);
}

describe('auth (HTTP, rolled-back transaction on the dev DB)', () => {
  let before: Awaited<ReturnType<typeof counts>>;

  beforeAll(async () => {
    before = await counts();
  });

  afterAll(async () => {
    const after = await counts();
    expect(after).toEqual(before); // dev data untouched
    await disconnect();
  });

  it('1. login sets both cookies, stores only a hash, returns me', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const res = await http(app)
        .post('/auth/login')
        .send({ email: u.email, password: TEST_PASSWORD })
        .expect(200);
      const body = res.body as Body;
      expect(body.success).toBe(true);
      expect(typeof body.data?.accessToken).toBe('string');
      expect(body.data?.me).toMatchObject({
        user: { id: u.id, email: u.email },
      });
      const c = parseSetCookies(res);
      expect(c.raw.vista_at).toMatch(/Path=\/;/);
      expect(c.raw.vista_at).toMatch(/HttpOnly/);
      expect(c.raw.vista_at).toMatch(/SameSite=Lax/);
      expect(c.raw.vista_rt).toMatch(/Path=\/auth/);
      expect(c.raw.vista_rt).toMatch(/HttpOnly/);
      expect(c.raw.vista_rt).toMatch(/SameSite=Lax/);
      expect(c.raw.vista_at).not.toMatch(/Secure/);

      const sessions = await tx.refreshSession.findMany({
        where: { userId: u.id },
      });
      expect(sessions).toHaveLength(1);
      expect(sessions[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(sessions[0].tokenHash).not.toBe(c.value.vista_rt);
      expect(sessions[0].companyId).toBe(u.companyId);
      expectNoSecrets(res, c.value.vista_rt);
    }));

  it('2. reload keeps session: cookie or bearer works, neither is 401', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const viaCookie = await me(app, { at: s.at }).expect(200);
      expect((viaCookie.body as Body).data).toMatchObject({
        user: { id: u.id },
      });
      expectNoSecrets(viaCookie, s.rt);
      await http(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${s.accessToken}`)
        .expect(200);
      const none = await http(app).get('/auth/me').expect(401);
      expect(none.body).toMatchObject({ success: false });
      expect(typeof (none.body as Body).error).toBe('string');
    }));

  it('3. refresh rotates both cookies and revokes the old session and access token', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const res = await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(200);
      const c = parseSetCookies(res);
      expect(c.value.vista_at).not.toBe(s.at);
      expect(c.value.vista_rt).not.toBe(s.rt);
      expect((res.body as Body).data).toHaveProperty('accessToken');
      expectNoSecrets(res, c.value.vista_rt, s.rt);

      const sessions = await tx.refreshSession.findMany({
        where: { userId: u.id },
      });
      expect(sessions).toHaveLength(2);
      const old = sessions.find((x) => x.revokedAt !== null)!;
      const fresh = sessions.find((x) => x.revokedAt === null)!;
      expect(old.replacedById).toBe(fresh.id);
      expect(fresh.replacedById).toBeNull();

      await me(app, { at: c.value.vista_at }).expect(200);
      await me(app, { at: s.at }).expect(401); // old sid revoked (D9)
    }));

  it('4. replaying the old refresh token within grace is 401 and keeps the new session', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(200);
      const replay = await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(401);
      // Rotated-within-grace 401 must NOT clear cookies (developer decision).
      expect(replay.headers['set-cookie']).toBeUndefined();
      expect(replay.body).toEqual({ success: false, error: 'Session expired' });
      const active = await tx.refreshSession.count({
        where: { userId: u.id, revokedAt: null },
      });
      expect(active).toBe(1);
    }));

  it('5. replaying the old refresh token after grace revokes every session of the user', () =>
    inApp(async (app, tx) => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const other = await login(app, u.email); // second device
      await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(200);
      const old = await tx.refreshSession.findFirstOrThrow({
        where: { userId: u.id, replacedById: { not: null } },
      });
      await tx.refreshSession.update({
        where: { id: old.id },
        data: { revokedAt: new Date(Date.now() - 31_000) },
      });
      const reuse = await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(401);
      // Reuse after grace still clears both cookies.
      const rc = parseSetCookies(reuse);
      expect(rc.raw.vista_at).toMatch(/Max-Age=0/);
      expect(rc.raw.vista_rt).toMatch(/Max-Age=0/);
      expect(
        await tx.refreshSession.count({
          where: { userId: u.id, revokedAt: null },
        }),
      ).toBe(0);
      await me(app, { at: other.at }).expect(401);
      const warned = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(warned).toContain('reuse detected');
      expect(warned).toContain(u.id);
      expect(warned).not.toContain(s.rt);
      warn.mockRestore();
    }));

  it('6. logout revokes the session, clears cookies and is idempotent', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const res = await http(app)
        .post('/auth/logout')
        .set('Cookie', cookieHeader({ at: s.at, rt: s.rt }))
        .send({})
        .expect(200);
      expect(res.body).toEqual({ success: true, data: null });
      const c = parseSetCookies(res);
      expect(c.raw.vista_at).toMatch(/Max-Age=0/);
      expect(c.raw.vista_rt).toMatch(/Max-Age=0/);
      const row = await tx.refreshSession.findFirstOrThrow({
        where: { userId: u.id },
      });
      expect(row.revokedAt).not.toBeNull();
      expect(row.replacedById).toBeNull();
      await me(app, { at: s.at }).expect(401);
      await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(401);
      // Again with no cookie, and with a garbage cookie.
      await http(app).post('/auth/logout').send({}).expect(200);
      await http(app)
        .post('/auth/logout')
        .set('Cookie', cookieHeader({ rt: 'garbage' }))
        .send({})
        .expect(200);
    }));

  it('7. a deactivated user cannot log in and existing tokens stop working', () =>
    inApp(async (app, tx) => {
      const active = await mkLoginUser(tx);
      const s = await login(app, active.email);
      await tx.user.update({
        where: { id: active.id },
        data: { isActive: false },
      });
      const wrongPw = await http(app)
        .post('/auth/login')
        .send({ email: active.email, password: 'Wrong-Pass-999!' })
        .expect(401);
      const deactivated = await http(app)
        .post('/auth/login')
        .send({ email: active.email, password: TEST_PASSWORD })
        .expect(401);
      expect(deactivated.body).toEqual(wrongPw.body);
      expect(deactivated.body).toEqual({
        success: false,
        error: 'Invalid email or password',
      });
      await me(app, { at: s.at }).expect(401);
      await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(401);
      const row = await tx.refreshSession.findFirstOrThrow({
        where: { userId: active.id },
      });
      expect(row.revokedAt).not.toBeNull();
    }));

  it('8. unknown email and wrong password return identical 401 bodies', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const unknown = await http(app)
        .post('/auth/login')
        .send({ email: 'nobody@example.test', password: TEST_PASSWORD })
        .expect(401);
      const wrong = await http(app)
        .post('/auth/login')
        .send({ email: u.email, password: 'Wrong-Pass-999!' })
        .expect(401);
      expect(unknown.body).toEqual(wrong.body);
      expect(await tx.refreshSession.count({ where: { userId: u.id } })).toBe(
        0,
      );
    }));

  it('9. an expired refresh session is 401 for refresh and access', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      await tx.refreshSession.updateMany({
        where: { userId: u.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await me(app, { at: s.at }).expect(401);
      const res = await http(app)
        .post('/auth/refresh')
        .set('Cookie', cookieHeader({ rt: s.rt }))
        .send({})
        .expect(401);
      expect((res.body as Body).error).toBe('Session expired');
      const c = parseSetCookies(res);
      expect(c.raw.vista_at).toMatch(/Max-Age=0/);
      expect(c.raw.vista_rt).toMatch(/Max-Age=0/);
    }));

  describe('10. password change', () => {
    const patch = (app: INestApplication, s: Session, body: object) =>
      http(app)
        .patch('/auth/password')
        .set('Cookie', cookieHeader({ at: s.at, rt: s.rt }))
        .send(body);

    it('rejects a wrong current password with fieldErrors.currentPassword', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const res = await patch(app, s, {
          currentPassword: 'Wrong-Pass-999!',
          newPassword: NEW_PASSWORD,
        }).expect(400);
        const b = res.body as Body;
        expect(b.success).toBe(false);
        expect(b.error).toBe('Current password is incorrect');
        expect(b.fieldErrors?.currentPassword).toEqual([
          'Current password is incorrect',
        ]);
        await me(app, { at: s.at }).expect(200); // session untouched
      }));

    it('rejects a new password equal to the current one', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const res = await patch(app, s, {
          currentPassword: TEST_PASSWORD,
          newPassword: TEST_PASSWORD,
        }).expect(400);
        expect((res.body as Body).fieldErrors?.newPassword).toEqual([
          'New password must be different from the current password',
        ]);
      }));

    it('lists every failed policy rule in fieldErrors.newPassword', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const res = await patch(app, s, {
          currentPassword: TEST_PASSWORD,
          newPassword: 'abcdefgh',
        }).expect(400);
        const msgs = (res.body as Body).fieldErrors?.newPassword ?? [];
        expect(msgs).toHaveLength(3);
        expect(msgs.join('|')).toMatch(/uppercase/);
        expect(msgs.join('|')).toMatch(/digit/);
        expect(msgs.join('|')).toMatch(/symbol/);
      }));

    it('succeeds: rotates cookies, revokes all other sessions and old tokens, swaps the password', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const other = await login(app, u.email);
        const res = await patch(app, s, {
          currentPassword: TEST_PASSWORD,
          newPassword: NEW_PASSWORD,
        }).expect(200);
        const c = parseSetCookies(res);
        expect(c.value.vista_at).toBeTruthy();
        expect(c.value.vista_rt).toBeTruthy();
        expect(c.value.vista_rt).not.toBe(s.rt);
        expectNoSecrets(res, c.value.vista_rt, NEW_PASSWORD);

        await me(app, { at: s.at }).expect(401);
        await me(app, { at: other.at }).expect(401);
        await me(app, { at: c.value.vista_at }).expect(200);
        expect(
          await tx.refreshSession.count({
            where: { userId: u.id, revokedAt: null },
          }),
        ).toBe(1);

        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: TEST_PASSWORD })
          .expect(401);
        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: NEW_PASSWORD })
          .expect(200);
      }));

    it('succeeds with only the access cookie (no refresh cookie)', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const res = await http(app)
          .patch('/auth/password')
          .set('Cookie', cookieHeader({ at: s.at }))
          .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })
          .expect(200);
        const c = parseSetCookies(res);
        await me(app, { at: c.value.vista_at }).expect(200);
        await me(app, { at: s.at }).expect(401);
        expect(
          await tx.refreshSession.count({
            where: { userId: u.id, revokedAt: null },
          }),
        ).toBe(1);
      }));

    it('requires authentication', () =>
      inApp(async (app) => {
        await http(app)
          .patch('/auth/password')
          .send({ currentPassword: 'x', newPassword: NEW_PASSWORD })
          .expect(401);
      }));
  });

  it('11. validation: extra fields and bad email are 400 with the envelope', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const extra = await http(app)
        .post('/auth/login')
        .send({ email: u.email, password: TEST_PASSWORD, admin: true })
        .expect(400);
      expect((extra.body as Body).success).toBe(false);
      const bad = await http(app)
        .post('/auth/login')
        .send({ email: 'not-an-email', password: 'x' })
        .expect(400);
      expect((bad.body as Body).fieldErrors?.email?.length).toBeGreaterThan(0);
      const empty = await http(app).post('/auth/login').send({}).expect(400);
      expect((empty.body as Body).fieldErrors).toHaveProperty('email');
      expect((empty.body as Body).fieldErrors).toHaveProperty('password');
      const refresh = await http(app)
        .post('/auth/refresh')
        .send({ foo: 'bar' })
        .expect(400);
      expect((refresh.body as Body).success).toBe(false);
    }));

  it('12. health is public; unknown route is 404; a protected route without auth is 401', () =>
    inApp(async (app) => {
      const health = await http(app).get('/health').expect(200);
      expect(health.body).toEqual({ success: true, data: { status: 'ok' } });
      // Nest runs no guards for unmatched routes, so this is 404 not 401.
      await http(app).get('/definitely-not-a-route').expect(404);
      await http(app).get('/auth/me').expect(401);
    }));

  it('13. concurrent refresh with the same token yields exactly one 200', () =>
    inApp(async (app, tx) => {
      const u = await mkLoginUser(tx);
      const s = await login(app, u.email);
      const go = () =>
        http(app)
          .post('/auth/refresh')
          .set('Cookie', cookieHeader({ rt: s.rt }))
          .send({});
      const [a, b] = await Promise.all([go(), go()]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([200, 401]);
      const loser = a.status === 401 ? a : b;
      // Lost-race 401 must NOT clear cookies (developer decision).
      expect(loser.headers['set-cookie']).toBeUndefined();
      const winner = a.status === 200 ? a : b;
      const old = await tx.refreshSession.findFirstOrThrow({
        where: { userId: u.id, replacedById: { not: null } },
      });
      expect(old.revokedAt).not.toBeNull();
      // The winner's access token is bound to the session the old one points to.
      const wc = parseSetCookies(winner);
      const meRes = await me(app, { at: wc.value.vista_at }).expect(200);
      expect(meRes.status).toBe(200);
      // The $transaction double rolls back like a real tx, so a loser that lost
      // the conditional update leaves nothing behind: always old + new.
      expect(await tx.refreshSession.count({ where: { userId: u.id } })).toBe(
        2,
      );
      // Which branch ran: a rollback means the loser hit the conditional-update
      // path; none means it was served by the already-rotated (grace) path.
      console.log(
        `[test 13] branch: ${txStats.rollbacks > 0 ? 'conditional-update (rolled back)' : 'grace (already rotated)'}`,
      );
    }));

  describe('14. rate limits', () => {
    it('login: 5 wrong per account then 429; other account unaffected', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const attempt = (email: string) =>
          http(app)
            .post('/auth/login')
            .send({ email, password: 'Wrong-Pass-999!' });
        for (let i = 0; i < 5; i++) await attempt(u.email).expect(401);
        const limited = await attempt(u.email).expect(429);
        const b = limited.body as Body;
        expect(b.success).toBe(false);
        expect(b.error).toMatch(
          /^Too many attempts\. Try again in \d+ seconds\.$/,
        );
        expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
        // Case/whitespace variants share the account key.
        await attempt(u.email.toUpperCase()).expect(429);
        await attempt('b@x.test').expect(401);
      }));

    it('login: 30 across different emails then the 31st is 429 (per IP)', () =>
      inApp(async (app) => {
        for (let i = 0; i < 30; i++) {
          await http(app)
            .post('/auth/login')
            .send({ email: `ip${i}@x.test`, password: 'Wrong-Pass-999!' })
            .expect(401);
        }
        const res = await http(app)
          .post('/auth/login')
          .send({ email: 'ip-last@x.test', password: 'Wrong-Pass-999!' })
          .expect(429);
        expect((res.body as Body).success).toBe(false);
        expect(res.headers['retry-after']).toBeDefined();
      }));

    it('password change: the 6th request is 429', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const go = () =>
          http(app)
            .patch('/auth/password')
            .set('Cookie', cookieHeader({ at: s.at, rt: s.rt }))
            .send({
              currentPassword: 'Wrong-Pass-999!',
              newPassword: NEW_PASSWORD,
            });
        for (let i = 0; i < 5; i++) await go().expect(400);
        const res = await go().expect(429);
        expect((res.body as Body).error).toMatch(/^Too many attempts/);
        expect(res.headers['retry-after']).toBeDefined();
      }));

    it('refresh: the 31st request is 429 and cookies are not cleared', () =>
      inApp(async (app) => {
        for (let i = 0; i < 30; i++) {
          await http(app).post('/auth/refresh').send({}).expect(401);
        }
        const res = await http(app).post('/auth/refresh').send({}).expect(429);
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers['retry-after']).toBeDefined();
      }));

    it('/auth/me and /auth/logout are never throttled', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        for (let i = 0; i < 35; i++) {
          await http(app)
            .get('/auth/me')
            .set('Authorization', `Bearer ${s.accessToken}`)
            .expect(200);
        }
        for (let i = 0; i < 35; i++) {
          await http(app).post('/auth/logout').send({}).expect(200);
        }
      }));
  });

  describe('/auth/me per built-in role', () => {
    const FLAG_KEYS = [
      ['canView', 'view'],
      ['canCreate', 'create'],
      ['canEdit', 'edit'],
      ['canDelete', 'delete'],
      ['canImport', 'import'],
      ['canExport', 'export'],
      ['canAssign', 'assign'],
      ['canSend', 'send'],
      ['canConfigure', 'configure'],
    ] as const;

    it.each(BUILT_IN_ROLES.map((r) => [r.name, r] as const))(
      '%s logs in and gets the right matrix',
      (_name, def) =>
        inApp(async (app, tx) => {
          const u = await mkLoginUser(tx, { roleCode: def.code });
          const s = await login(app, u.email);
          const res = await me(app, { at: s.at }).expect(200);
          const data = (res.body as Body).data as {
            isSuperAdmin: boolean;
            role: { systemRole: string; name: string };
            company: { id: string };
            permissions: Record<string, Record<string, unknown>>;
          };
          expect(data.company.id).toBe(u.companyId);
          expect(data.role.systemRole).toBe(def.code);
          expect(data.isSuperAdmin).toBe(def.code === 'SUPER_ADMIN');
          const modules = Object.keys(data.permissions);
          expect(modules).toHaveLength(17);
          expectNoSecrets(res, s.rt);

          if (def.matrix === null) {
            for (const m of modules) {
              expect(data.permissions[m].scope).toBe('COMPANY');
              for (const [, k] of FLAG_KEYS) {
                expect(data.permissions[m][k]).toBe(true);
              }
            }
            return;
          }
          for (const [m, d] of Object.entries(def.matrix)) {
            expect(data.permissions[m].scope).toBe(d.scope);
            for (const [cap, k] of FLAG_KEYS) {
              expect(data.permissions[m][k]).toBe(d.flags.includes(cap));
            }
          }
        }),
    );

    it('a custom role with a missing row gets all-false at OWN for that module', () =>
      inApp(async (app, tx) => {
        const company = await mkCompany(tx);
        const role = await tx.companyRole.create({
          data: { companyId: company.id, code: 'CUSTOM_X', name: 'Custom X' },
        });
        await tx.rolePermission.create({
          data: {
            companyId: company.id,
            roleId: role.id,
            module: 'LEADS',
            scope: 'TEAM',
            canView: true,
          },
        });
        const known = await mkLoginUserIn(tx, company.id, role.id);
        const s = await login(app, known.email);
        const res = await me(app, { at: s.at }).expect(200);
        const perms = (
          (res.body as Body).data as {
            permissions: Record<string, Record<string, unknown>>;
          }
        ).permissions;
        expect(perms.LEADS).toMatchObject({ view: true, scope: 'TEAM' });
        expect(perms.DEALS).toMatchObject({
          view: false,
          create: false,
          edit: false,
          delete: false,
          import: false,
          export: false,
          assign: false,
          send: false,
          configure: false,
          scope: 'OWN',
        });
      }));
  });

  describe('token binding and company isolation', () => {
    const signer = () =>
      new JwtService({
        secret: process.env.JWT_ACCESS_SECRET,
        signOptions: { algorithm: 'HS256', expiresIn: 600 },
      });

    it('rejects a token whose cid does not match the user company', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const other = await mkCompany(tx);
        const s = await login(app, u.email);
        const sid = (
          await tx.refreshSession.findFirstOrThrow({ where: { userId: u.id } })
        ).id;
        const forged = signer().sign({ sub: u.id, sid, cid: other.id });
        await me(app, { at: forged }).expect(401);
        const good = signer().sign({ sub: u.id, sid, cid: u.companyId });
        await me(app, { at: good }).expect(200);
        expect(s.at).toBeTruthy();
      }));

    it('rejects a token whose sub does not own the session', () =>
      inApp(async (app, tx) => {
        const a = await mkLoginUser(tx);
        const b = await mkLoginUser(tx);
        await login(app, a.email);
        const sid = (
          await tx.refreshSession.findFirstOrThrow({ where: { userId: a.id } })
        ).id;
        const forged = signer().sign({ sub: b.id, sid, cid: b.companyId });
        await me(app, { at: forged }).expect(401);
      }));

    it('rejects a token signed with the wrong secret', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        await login(app, u.email);
        const sid = (
          await tx.refreshSession.findFirstOrThrow({ where: { userId: u.id } })
        ).id;
        const bad = new JwtService({ secret: 'z'.repeat(40) }).sign({
          sub: u.id,
          sid,
          cid: u.companyId,
        });
        await me(app, { at: bad }).expect(401);
      }));

    it('rejects an unsigned alg:none token', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        await login(app, u.email);
        const sid = (
          await tx.refreshSession.findFirstOrThrow({ where: { userId: u.id } })
        ).id;
        const enc = (o: object) =>
          Buffer.from(JSON.stringify(o)).toString('base64url');
        const unsigned = `${enc({ alg: 'none', typ: 'JWT' })}.${enc({
          sub: u.id,
          sid,
          cid: u.companyId,
          exp: Math.floor(Date.now() / 1000) + 600,
        })}.`;
        await me(app, { at: unsigned }).expect(401);
      }));

    it('a session never crosses companies: me returns only the caller company', () =>
      inApp(async (app, tx) => {
        const a = await mkLoginUser(tx);
        const b = await mkLoginUser(tx);
        const s = await login(app, a.email);
        const res = await me(app, { at: s.at }).expect(200);
        const data = (res.body as Body).data as {
          company: { id: string };
          user: { id: string };
        };
        expect(data.company.id).toBe(a.companyId);
        expect(data.company.id).not.toBe(b.companyId);
        expect(data.user.id).toBe(a.id);
      }));
  });

  describe('atomicity (savepoint-backed $transaction double)', () => {
    afterEach(() => jest.restoreAllMocks());

    it('password change that fails mid-transaction leaves no partial writes', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        const before = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
        jest
          .spyOn(Logger.prototype, 'error')
          .mockImplementation(() => undefined);
        // Throws after the user update, the session revocation and the session insert.
        jest
          .spyOn(TokenService.prototype, 'signAccessToken')
          .mockImplementationOnce(() => {
            throw new Error('boom');
          });
        const res = await http(app)
          .patch('/auth/password')
          .set('Cookie', cookieHeader({ at: s.at, rt: s.rt }))
          .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })
          .expect(500);
        expect(res.body).toEqual({
          success: false,
          error: 'Something went wrong',
        });
        const after = await tx.user.findUniqueOrThrow({ where: { id: u.id } });
        expect(after.passwordHash).toBe(before.passwordHash);
        const rows = await tx.refreshSession.findMany({
          where: { userId: u.id },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].revokedAt).toBeNull();
        await me(app, { at: s.at }).expect(200); // session survives
        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: TEST_PASSWORD })
          .expect(200);
      }));

    it('refresh rotation that fails mid-transaction leaves no partial writes', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        const s = await login(app, u.email);
        jest
          .spyOn(Logger.prototype, 'error')
          .mockImplementation(() => undefined);
        // Throws after the new session insert (before the old one is rotated).
        jest
          .spyOn(TokenService.prototype, 'signAccessToken')
          .mockImplementationOnce(() => {
            throw new Error('boom');
          });
        await http(app)
          .post('/auth/refresh')
          .set('Cookie', cookieHeader({ rt: s.rt }))
          .send({})
          .expect(500);
        const rows = await tx.refreshSession.findMany({
          where: { userId: u.id },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].revokedAt).toBeNull();
        expect(rows[0].replacedById).toBeNull();
        // The original refresh token still works afterwards.
        await http(app)
          .post('/auth/refresh')
          .set('Cookie', cookieHeader({ rt: s.rt }))
          .send({})
          .expect(200);
      }));
  });

  describe('invariants', () => {
    it('auth.controller.ts imports no Prisma', () => {
      const src = fs.readFileSync(
        path.join(__dirname, '../src/auth/auth.controller.ts'),
        'utf8',
      );
      expect(src).not.toMatch(/prisma/i);
    });

    it('a failed login leaves no session rows', () =>
      inApp(async (app, tx) => {
        const u = await mkLoginUser(tx);
        await http(app)
          .post('/auth/login')
          .send({ email: u.email, password: 'Wrong-Pass-999!' })
          .expect(401);
        expect(await tx.refreshSession.count({ where: { userId: u.id } })).toBe(
          0,
        );
      }));

    it('auth.service.ts uses only the callback form of $transaction (D14)', () => {
      const src = fs.readFileSync(
        path.join(__dirname, '../src/auth/auth.service.ts'),
        'utf8',
      );
      expect(src).not.toMatch(/\$transaction\(\s*\[/);
    });
  });
});
