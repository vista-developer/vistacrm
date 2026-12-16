/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
import { Controller, Get, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { PermissionModule } from '../src/generated/prisma/client';
import {
  createTestApp,
  login,
  mkBuiltInRole,
  mkLoginUserIn,
  TestApp,
} from './helpers/app';
import { disconnect, mkCompany, mkRole, Tx, withRollback } from './helpers/db';

const FORBIDDEN = {
  success: false,
  error: 'You do not have permission to do this.',
};
const MODULES = Object.values(PermissionModule);

@Controller('test-undecorated')
class UndecoratedController {
  @Get()
  get() {
    return { ok: true };
  }
}

type Flags = Partial<Record<string, boolean>>;
const ALL_OFF = {
  view: false,
  create: false,
  edit: false,
  delete: false,
  import: false,
  export: false,
  assign: false,
  send: false,
  configure: false,
};
const entry = (
  module: string,
  scope: string,
  flags: Flags = {},
): Record<string, unknown> => ({ module, scope, ...ALL_OFF, ...flags });

/** 17-entry matrix, all off at OWN, with overrides. */
function matrix(over: Record<string, [string, Flags]> = {}) {
  return MODULES.map((m) =>
    over[m] ? entry(m, over[m][0], over[m][1]) : entry(m, 'OWN'),
  );
}

async function setup(tx: Tx) {
  const company = await mkCompany(tx);
  const roles: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const users: Record<string, string> = {};
  const app = await createTestApp(tx, { controllers: [UndecoratedController] });
  for (const def of BUILT_IN_ROLES) {
    const r = await mkBuiltInRole(tx, company.id, def);
    roles[def.code] = r.id;
    const u = await mkLoginUserIn(tx, company.id, r.id);
    users[def.code] = u.id;
    tokens[def.code] = (await login(app, u.email)).accessToken;
  }
  const http = request(app.getHttpServer() as App);
  const as = (
    code: string,
    method: 'get' | 'post' | 'put' | 'delete',
    url: string,
  ) => http[method](url).set('Authorization', `Bearer ${tokens[code]}`);
  return { app, company, roles, tokens, users, http, as };
}

describe('roles (db)', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });
  afterAll(disconnect);

  const run = (
    fn: (ctx: Awaited<ReturnType<typeof setup>>, tx: Tx) => Promise<void>,
  ) =>
    withRollback(async (tx) => {
      const ctx = await setup(tx);
      app = ctx.app;
      await fn(ctx, tx);
    });

  it('401 without auth on every route', () =>
    run(async ({ http, roles }) => {
      const id = roles.SALES;
      await http.get('/roles').expect(401);
      await http.get(`/roles/${id}`).expect(401);
      await http.post('/roles').send({}).expect(401);
      await http.put(`/roles/${id}`).send({}).expect(401);
      await http.delete(`/roles/${id}`).expect(401);
    }));

  describe('guard per built-in role', () => {
    const table: [string, boolean][] = [
      ['SUPER_ADMIN', true],
      ['ADMIN', true], // ROLES view only
      ['MANAGER', false],
      ['SALES', false],
      ['SERVICE_STAFF', false],
    ];
    it.each(table)('%s read allowed=%s', (code, canRead) =>
      run(async ({ as, roles }) => {
        const list = await as(code, 'get', '/roles');
        const one = await as(code, 'get', `/roles/${roles.SALES}`);
        if (canRead) {
          expect(list.status).toBe(200);
          expect(one.status).toBe(200);
        } else {
          expect(list.status).toBe(403);
          expect(list.body).toEqual(FORBIDDEN);
          expect(one.status).toBe(403);
        }
      }),
    );

    it.each(['ADMIN', 'MANAGER', 'SALES', 'SERVICE_STAFF'])(
      '%s cannot write',
      (code) =>
        run(async ({ as, roles }) => {
          const body = { name: 'X Role', permissions: matrix() };
          const res = [
            await as(code, 'post', '/roles').send(body),
            await as(code, 'put', `/roles/${roles.SALES}`).send(body),
            await as(code, 'delete', `/roles/${roles.SALES}`),
          ];
          for (const r of res) {
            expect(r.status).toBe(403);
            expect(r.body).toEqual(FORBIDDEN);
          }
        }),
    );

    it('SUPER_ADMIN can write', () =>
      run(async ({ as }) => {
        const c = await as('SUPER_ADMIN', 'post', '/roles').send({
          name: 'Temp',
          permissions: matrix(),
        });
        expect(c.status).toBe(201);
        await as('SUPER_ADMIN', 'put', `/roles/${c.body.data.id}`)
          .send({ name: 'Temp2', permissions: matrix() })
          .expect(200);
        await as('SUPER_ADMIN', 'delete', `/roles/${c.body.data.id}`).expect(
          200,
        );
      }));
  });

  it('happy path: create (17 rows) -> get -> update -> delete', () =>
    run(async ({ as }, tx) => {
      const c = await as('SUPER_ADMIN', 'post', '/roles').send({
        name: 'Senior Sales',
        description: 'd',
        permissions: matrix({ LEADS: ['TEAM', { view: true, edit: true }] }),
      });
      expect(c.status).toBe(201);
      const role = c.body.data;
      expect(role.code).toBe('SENIOR_SALES');
      expect(role.isSystem).toBe(false);
      expect(
        await tx.rolePermission.count({ where: { roleId: role.id } }),
      ).toBe(17);

      const g = await as('SUPER_ADMIN', 'get', `/roles/${role.id}`).expect(200);
      expect(g.body.data.permissions).toHaveLength(17);
      expect(
        g.body.data.permissions.map((p: { module: string }) => p.module),
      ).toEqual(MODULES);

      const u = await as('SUPER_ADMIN', 'put', `/roles/${role.id}`)
        .send({
          name: 'Senior Sales 2',
          permissions: matrix({ LEADS: ['COMPANY', { view: true }] }),
        })
        .expect(200);
      expect(u.body.data.code).toBe('SENIOR_SALES');
      expect(u.body.data.name).toBe('Senior Sales 2');
      const leads = u.body.data.permissions.find(
        (p: { module: string }) => p.module === 'LEADS',
      );
      expect(leads).toMatchObject({
        scope: 'COMPANY',
        view: true,
        edit: false,
      });
      expect(
        await tx.rolePermission.count({ where: { roleId: role.id } }),
      ).toBe(17);

      const l = await as('SUPER_ADMIN', 'get', '/roles').expect(200);
      expect(
        l.body.data.items.some((i: { id: string }) => i.id === role.id),
      ).toBe(true);

      await as('SUPER_ADMIN', 'delete', `/roles/${role.id}`)
        .expect(200)
        .expect((r) => expect(r.body.data).toEqual({ id: role.id }));
      expect(
        await tx.rolePermission.count({ where: { roleId: role.id } }),
      ).toBe(0);
    }));

  it('Super Admin role is hidden and locked', () =>
    run(async ({ as, roles }, tx) => {
      const l = await as('SUPER_ADMIN', 'get', '/roles').expect(200);
      expect(l.body.data.items.map((i: { id: string }) => i.id)).not.toContain(
        roles.SUPER_ADMIN,
      );
      expect(l.body.data.total).toBe(4);
      await as('SUPER_ADMIN', 'get', `/roles/${roles.SUPER_ADMIN}`).expect(404);
      await as('SUPER_ADMIN', 'put', `/roles/${roles.SUPER_ADMIN}`)
        .send({ name: 'Boss', permissions: matrix() })
        .expect(403);
      await as('SUPER_ADMIN', 'delete', `/roles/${roles.SUPER_ADMIN}`).expect(
        403,
      );
      expect(
        await tx.rolePermission.count({ where: { roleId: roles.SUPER_ADMIN } }),
      ).toBe(0);
    }));

  it('delegated editor: no self-edit, no escalation', () =>
    run(async ({ company, roles, http }, tx) => {
      const cr = await tx.companyRole.create({
        data: { companyId: company.id, code: 'ROLE_ADMIN', name: 'Role Admin' },
      });
      const rows = matrix({
        ROLES: [
          'COMPANY',
          { view: true, create: true, edit: true, delete: true },
        ],
        LEADS: ['OWN', { view: true, create: true, edit: true }],
      });
      await tx.rolePermission.createMany({
        data: rows.map((r) => ({
          companyId: company.id,
          roleId: cr.id,
          module: r.module as PermissionModule,
          scope: r.scope as 'OWN',
          canView: r.view as boolean,
          canCreate: r.create as boolean,
          canEdit: r.edit as boolean,
          canDelete: r.delete as boolean,
        })),
      });
      const u = await mkLoginUserIn(tx, company.id, cr.id);
      const token = (await login(app!, u.email)).accessToken;
      const h = (m: 'put' | 'delete' | 'post', url: string) =>
        http[m](url).set('Authorization', `Bearer ${token}`);

      // allowed: stay within own access
      await h('put', `/roles/${roles.SALES}`)
        .send({
          name: 'Sales',
          permissions: matrix({ LEADS: ['OWN', { view: true, edit: true }] }),
        })
        .expect(200);
      // self edit / delete
      await h('put', `/roles/${cr.id}`)
        .send({ name: 'Role Admin', permissions: rows })
        .expect(403);
      await h('delete', `/roles/${cr.id}`).expect(403);
      // action escalation
      await h('put', `/roles/${roles.SALES}`)
        .send({
          name: 'Sales',
          permissions: matrix({ LEADS: ['OWN', { view: true, delete: true }] }),
        })
        .expect(403);
      // scope escalation
      await h('put', `/roles/${roles.SALES}`)
        .send({
          name: 'Sales',
          permissions: matrix({ LEADS: ['TEAM', { view: true }] }),
        })
        .expect(403);
      await h('post', '/roles')
        .send({
          name: 'Esc',
          permissions: matrix({ LEADS: ['OWN', { view: true, delete: true }] }),
        })
        .expect(403);
    }));

  it('validation and conflicts', () =>
    run(async ({ as, roles, company }, tx) => {
      const post = (b: unknown) =>
        as('SUPER_ADMIN', 'post', '/roles').send(b as object);
      const bad = await post({
        name: 'V',
        permissions: matrix({ LEADS: ['OWN', { view: false, create: true }] }),
      });
      expect(bad.status).toBe(400);
      expect(
        Object.keys(
          bad.body.fieldErrors ?? bad.body.error?.fieldErrors ?? bad.body,
        ),
      ).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/permissions\.\d+\.view/),
        ]),
      );
      await post({ name: 'Short', permissions: matrix().slice(1) }).expect(400);
      await post({
        name: 'Dup mod',
        permissions: [...matrix().slice(1), matrix()[1]],
      }).expect(400);
      await post({ name: 'Extra', permissions: matrix(), bogus: 1 }).expect(
        400,
      );

      await post({ name: 'Dupe', permissions: matrix() }).expect(201);
      await post({ name: 'dupe', permissions: matrix() }).expect(409);

      // delete refusals
      await as('SUPER_ADMIN', 'delete', `/roles/${roles.MANAGER}`).expect(403);
      const withUsers = await mkRole(tx, company.id);
      await mkLoginUserIn(tx, company.id, withUsers.id);
      await as('SUPER_ADMIN', 'delete', `/roles/${withUsers.id}`).expect(409);
      const def = await mkRole(tx, company.id, { isDefault: true });
      await as('SUPER_ADMIN', 'delete', `/roles/${def.id}`).expect(409);
      await as('SUPER_ADMIN', 'delete', `/roles/${roles.SALES}`).expect(403);
    }));

  it('default deny on an undecorated route; /auth/me works for every role', () =>
    run(async ({ as, http }) => {
      await http.get('/test-undecorated').expect(401);
      for (const def of BUILT_IN_ROLES) {
        const r = await as(def.code, 'get', '/test-undecorated');
        expect(r.status).toBe(403);
        expect(r.body).toEqual(FORBIDDEN);
        await as(def.code, 'get', '/auth/me').expect(200);
      }
    }));
});

export type { TestApp };
