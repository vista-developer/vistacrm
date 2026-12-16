import * as bcrypt from 'bcrypt';
import {
  ALL_CAPABILITIES,
  BUILT_IN_ROLES,
  DEFAULT_ROLE_CODE,
  PERMISSION_MODULES,
} from '../prisma/seed/built-in-roles';
import { runSeed, SeedEnv, SeedEnvError } from '../prisma/seed/run-seed';
import { PASSWORD_RULE_MESSAGES } from '../src/common/password-policy';
import {
  asSeedClient,
  counts,
  disconnect,
  emptyAll,
  withRollback,
} from './helpers/db';

const env: SeedEnv = {
  adminEmail: 'seed-test-admin@example.test',
  adminPassword: 'Seed-Test-Pass-123!',
  adminName: 'Seed Test Admin',
  companyName: 'Seed Test Company',
  companyTimezone: 'Asia/Dubai',
};

describe('seed (runs in a rolled-back transaction on an emulated empty DB)', () => {
  let before: Awaited<ReturnType<typeof counts>>;

  beforeAll(async () => {
    before = await counts();
  });

  afterAll(async () => {
    const after = await counts();
    expect(after).toEqual(before); // dev data untouched
    await disconnect();
  });

  it('1+4+5. first run creates company, 5 roles, 68 rows, admin; Super Admin has 0 rows; one default = SALES', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      const s = await runSeed(asSeedClient(tx), env);
      expect(s.companyCreated).toBe(true);
      expect(await tx.company.count()).toBe(1);
      const roles = await tx.companyRole.findMany();
      expect(roles).toHaveLength(5);
      for (const r of roles) {
        expect(r.isSystem).toBe(true);
        expect(r.systemRole).toBe(r.code);
      }
      expect(await tx.rolePermission.count()).toBe(68);
      const sa = roles.find((r) => r.systemRole === 'SUPER_ADMIN')!;
      expect(await tx.rolePermission.count({ where: { roleId: sa.id } })).toBe(
        0,
      );
      for (const r of roles.filter((r) => r.systemRole !== 'SUPER_ADMIN')) {
        expect(await tx.rolePermission.count({ where: { roleId: r.id } })).toBe(
          17,
        );
      }
      const users = await tx.user.findMany();
      expect(users).toHaveLength(1);
      expect(users[0].companyRoleId).toBe(sa.id);
      expect(users[0].isActive).toBe(true);
      expect(
        await bcrypt.compare(env.adminPassword, users[0].passwordHash),
      ).toBe(true);
      const defaults = roles.filter((r) => r.isDefault);
      expect(defaults).toHaveLength(1);
      expect(defaults[0].code).toBe(DEFAULT_ROLE_CODE);
      expect(defaults[0].code).toBe('SALES');
    });
  });

  it('2+4. second run changes nothing (counts, ids, password hash)', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      await runSeed(asSeedClient(tx), env);
      const snap = async () => ({
        c: await counts(tx),
        company: (await tx.company.findMany({ select: { id: true } })).map(
          (x) => x.id,
        ),
        roles: (
          await tx.companyRole.findMany({
            select: { id: true },
            orderBy: { id: 'asc' },
          })
        ).map((x) => x.id),
        perms: (
          await tx.rolePermission.findMany({
            select: { id: true },
            orderBy: { id: 'asc' },
          })
        ).map((x) => x.id),
        user: await tx.user.findMany({
          select: { id: true, passwordHash: true },
        }),
      });
      const a = await snap();
      const s2 = await runSeed(asSeedClient(tx), env);
      expect(s2.companyCreated).toBe(false);
      expect(s2.rolesCreated).toBe(0);
      expect(s2.permissionRowsCreated).toBe(0);
      expect(s2.adminCreated).toBe(false);
      expect(await snap()).toEqual(a);
      expect(s2.permissionRows.SUPER_ADMIN).toBe(0);
    });
  });

  it('3. customisation survives re-seed; only the missing row is recreated', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      await runSeed(asSeedClient(tx), env);
      const role = (code: 'ADMIN' | 'MANAGER' | 'SALES') =>
        tx.companyRole.findFirstOrThrow({ where: { systemRole: code } });
      const manager = await role('MANAGER');
      await tx.rolePermission.update({
        where: { roleId_module: { roleId: manager.id, module: 'LEADS' } },
        data: { canDelete: true },
      });
      const sales = await role('SALES');
      await tx.rolePermission.delete({
        where: { roleId_module: { roleId: sales.id, module: 'TASKS' } },
      });
      const admin = await role('ADMIN');
      await tx.companyRole.update({
        where: { id: admin.id },
        data: { name: 'Renamed Admin' },
      });

      const s = await runSeed(asSeedClient(tx), env);
      expect(s.permissionRowsCreated).toBe(1);
      expect(
        (
          await tx.rolePermission.findUniqueOrThrow({
            where: { roleId_module: { roleId: manager.id, module: 'LEADS' } },
          })
        ).canDelete,
      ).toBe(true);
      expect((await role('ADMIN')).name).toBe('Renamed Admin');
      const restored = await tx.rolePermission.findUniqueOrThrow({
        where: { roleId_module: { roleId: sales.id, module: 'TASKS' } },
      });
      const def = BUILT_IN_ROLES.find((r) => r.code === 'SALES')!.matrix!.TASKS;
      expect(restored.scope).toBe(def.scope);
      for (const c of ALL_CAPABILITIES)
        expect(restored[c]).toBe(def.flags.includes(c));
      expect(await tx.rolePermission.count()).toBe(68);
    });
  });

  it('6. seeded matrix equals BUILT_IN_ROLES for every module', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      await runSeed(asSeedClient(tx), env);
      for (const def of BUILT_IN_ROLES.filter((r) => r.matrix)) {
        const role = await tx.companyRole.findFirstOrThrow({
          where: { systemRole: def.code },
        });
        for (const module of PERMISSION_MODULES) {
          const row = await tx.rolePermission.findUniqueOrThrow({
            where: { roleId_module: { roleId: role.id, module } },
          });
          const exp = def.matrix![module];
          expect({ role: def.code, module, scope: row.scope }).toEqual({
            role: def.code,
            module,
            scope: exp.scope,
          });
          for (const c of ALL_CAPABILITIES) {
            expect({ role: def.code, module, c, v: row[c] }).toEqual({
              role: def.code,
              module,
              c,
              v: exp.flags.includes(c),
            });
          }
        }
      }
    });
  });

  describe('7. invalid env rejects before any row is written', () => {
    const cases: [string, Partial<SeedEnv>][] = [
      ['missing admin email', { adminEmail: '' }],
      ['invalid timezone', { companyTimezone: 'Not/AZone' }],
    ];
    it.each(cases)('%s', async (_n, override) => {
      await withRollback(async (tx) => {
        await emptyAll(tx);
        await expect(
          runSeed(asSeedClient(tx), { ...env, ...override }),
        ).rejects.toBeInstanceOf(SeedEnvError);
        expect(await counts(tx)).toEqual({
          companies: 0,
          roles: 0,
          permissions: 0,
          users: 0,
          teams: 0,
          sessions: 0,
        });
      });
    });
  });

  describe('7b. password policy: one case per failed rule', () => {
    const ruleCases: [keyof typeof PASSWORD_RULE_MESSAGES, string][] = [
      ['minLength', 'Ab1!xyz'],
      ['maxBytes', 'Aa1!' + 'x'.repeat(69)],
      ['maxBytes', 'Aa1!' + 'é'.repeat(40)], // 44 chars, 84 bytes
      ['uppercase', 'seed-test-pass-123!'],
      ['lowercase', 'SEED-TEST-PASS-123!'],
      ['digit', 'Seed-Test-Pass-abc!'],
      ['symbol', 'SeedTestPass123'],
    ];
    it.each(ruleCases)('%s', async (rule, adminPassword) => {
      await withRollback(async (tx) => {
        await emptyAll(tx);
        const err: unknown = await runSeed(asSeedClient(tx), {
          ...env,
          adminPassword,
        }).then(
          () => null,
          (e: unknown) => e,
        );
        expect(err).toBeInstanceOf(SeedEnvError);
        const msg = (err as SeedEnvError).message;
        expect(msg).toContain(
          'SEED_ADMIN_PASSWORD does not meet the password policy',
        );
        expect(msg).toContain(PASSWORD_RULE_MESSAGES[rule]);
        expect(msg).not.toContain(adminPassword);
        expect((await counts(tx)).users).toBe(0);
      });
    });
  });

  it('7c. an exactly-8-character password with all four classes is accepted', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      await runSeed(asSeedClient(tx), { ...env, adminPassword: 'Abcdef1!' });
      const u = await tx.user.findFirstOrThrow();
      expect(await bcrypt.compare('Abcdef1!', u.passwordHash)).toBe(true);
    });
  });

  it('8. admin email with uppercase and spaces is stored lowercase and trimmed', async () => {
    await withRollback(async (tx) => {
      await emptyAll(tx);
      await runSeed(asSeedClient(tx), {
        ...env,
        adminEmail: '  Seed-Test-Admin@Example.TEST  ',
      });
      const u = await tx.user.findFirstOrThrow();
      expect(u.email).toBe('seed-test-admin@example.test');
    });
  });
});

describe('seed against the real seeded dev DB (read-only, inside a rolled-back tx)', () => {
  afterAll(async () => {
    await disconnect();
  });

  it('existing state satisfies the seed invariants', async () => {
    await withRollback(async (tx) => {
      const roles = await tx.companyRole.findMany();
      if (roles.length === 0) return; // not seeded; nothing to assert
      const builtIns = [
        'SUPER_ADMIN',
        'ADMIN',
        'MANAGER',
        'SALES',
        'SERVICE_STAFF',
      ] as const;
      for (const sr of builtIns) {
        const matching = roles.filter((r) => r.systemRole === sr);
        expect(matching).toHaveLength(1);
        const n = await tx.rolePermission.count({
          where: { roleId: matching[0].id },
        });
        expect(n).toBe(sr === 'SUPER_ADMIN' ? 0 : 17);
      }
      expect(roles.filter((r) => r.isDefault).map((r) => r.systemRole)).toEqual(
        ['SALES'],
      );
      const sa = roles.find((r) => r.systemRole === 'SUPER_ADMIN')!;
      expect(
        await tx.user.count({ where: { companyRoleId: sa.id } }),
      ).toBeGreaterThanOrEqual(1);
    });
  });
});
