import {
  counts,
  disconnect,
  mkCompany,
  mkRole,
  mkUser,
  rejection,
  uid,
  withRollback,
} from './helpers/db';

const HASH = 'a'.repeat(64);

describe('schema constraints (each test runs in a rolled-back transaction)', () => {
  let before: Awaited<ReturnType<typeof counts>>;
  beforeAll(async () => {
    before = await counts();
  });
  afterAll(async () => {
    expect(await counts()).toEqual(before);
    await disconnect();
  });

  it('1. duplicate (roleId, module) RolePermission fails', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      await tx.rolePermission.create({
        data: { companyId: c.id, roleId: r.id, module: 'LEADS' },
      });
      const err = await rejection(tx, () =>
        tx.rolePermission.create({
          data: { companyId: c.id, roleId: r.id, module: 'LEADS' },
        }),
      );
      expect(err).not.toBeNull();
    });
  });

  it('2. second default role in same company fails; other company is fine', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      await mkRole(tx, c.id, { isDefault: true });
      const err = await rejection(tx, () =>
        mkRole(tx, c.id, { isDefault: true }),
      );
      expect(err).not.toBeNull();
      expect(String(err!.message)).toMatch(
        /CompanyRole_one_default_per_company|Unique constraint/,
      );
      const c2 = await mkCompany(tx);
      await expect(
        mkRole(tx, c2.id, { isDefault: true }),
      ).resolves.toBeDefined();
    });
  });

  describe('3. CompanyRole rules', () => {
    it('duplicate code, name, systemRole fail', async () => {
      await withRollback(async (tx) => {
        const c = await mkCompany(tx);
        const r = await mkRole(tx, c.id, {
          systemRole: 'MANAGER',
          isSystem: true,
        });
        expect(
          await rejection(tx, () =>
            tx.companyRole.create({
              data: { companyId: c.id, code: r.code, name: 'other' },
            }),
          ),
        ).not.toBeNull();
        expect(
          await rejection(tx, () =>
            tx.companyRole.create({
              data: { companyId: c.id, code: 'OTHER_CODE', name: r.name },
            }),
          ),
        ).not.toBeNull();
        expect(
          await rejection(tx, () =>
            tx.companyRole.create({
              data: {
                companyId: c.id,
                code: 'OTHER2',
                name: 'o2',
                systemRole: 'MANAGER',
                isSystem: true,
              },
            }),
          ),
        ).not.toBeNull();
      });
    });
    it('lowercase code fails format CHECK', async () => {
      await withRollback(async (tx) => {
        const c = await mkCompany(tx);
        const err = await rejection(tx, () =>
          tx.companyRole.create({
            data: { companyId: c.id, code: 'lower', name: 'x' },
          }),
        );
        expect(err).not.toBeNull();
        expect(String(err!.message)).toMatch(
          /CompanyRole_code_format_check|check constraint/i,
        );
      });
    });
    it('isSystem / systemRole mismatch fails both ways', async () => {
      await withRollback(async (tx) => {
        const c = await mkCompany(tx);
        const a = await rejection(tx, () =>
          tx.companyRole.create({
            data: { companyId: c.id, code: 'A1', name: 'a1', isSystem: true },
          }),
        );
        const b = await rejection(tx, () =>
          tx.companyRole.create({
            data: {
              companyId: c.id,
              code: 'B1',
              name: 'b1',
              systemRole: 'SALES',
              isSystem: false,
            },
          }),
        );
        expect(a).not.toBeNull();
        expect(b).not.toBeNull();
        expect(String(a!.message)).toMatch(
          /CompanyRole_system_flag_check|check constraint/i,
        );
      });
    });
    it('two custom roles with null systemRole succeed', async () => {
      await withRollback(async (tx) => {
        const c = await mkCompany(tx);
        await mkRole(tx, c.id);
        await expect(mkRole(tx, c.id)).resolves.toBeDefined();
      });
    });
  });

  it('4. duplicate email fails; non-normalized email fails CHECK', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const u = await mkUser(tx, c.id, r.id);
      expect(
        await rejection(tx, () => mkUser(tx, c.id, r.id, { email: u.email })),
      ).not.toBeNull();
      const upper = await rejection(tx, () =>
        mkUser(tx, c.id, r.id, { email: `Up-${uid()}@example.test` }),
      );
      const spaced = await rejection(tx, () =>
        mkUser(tx, c.id, r.id, { email: ` sp-${uid()}@example.test ` }),
      );
      expect(upper).not.toBeNull();
      expect(spaced).not.toBeNull();
      expect(String(upper!.message)).toMatch(
        /User_email_normalized_check|check constraint/i,
      );
    });
  });

  it('5. user cannot be own reporting manager', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const u = await mkUser(tx, c.id, r.id);
      const err = await rejection(tx, () =>
        tx.user.update({
          where: { id: u.id },
          data: { reportingManagerId: u.id },
        }),
      );
      expect(err).not.toBeNull();
      expect(String(err!.message)).toMatch(
        /User_not_own_manager_check|check constraint/i,
      );
    });
  });

  it('6. duplicate Team (companyId, name) fails', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const m = await mkUser(tx, c.id, r.id);
      await tx.team.create({
        data: { companyId: c.id, name: 'Alpha', managerId: m.id },
      });
      expect(
        await rejection(tx, () =>
          tx.team.create({
            data: { companyId: c.id, name: 'Alpha', managerId: m.id },
          }),
        ),
      ).not.toBeNull();
    });
  });

  it('7. RefreshSession tokenHash format and uniqueness', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const u = await mkUser(tx, c.id, r.id);
      const mk = (tokenHash: string) =>
        tx.refreshSession.create({
          data: {
            companyId: c.id,
            userId: u.id,
            tokenHash,
            expiresAt: new Date(Date.now() + 1000),
          },
        });
      for (const bad of [
        'short',
        'A'.repeat(64),
        'g'.repeat(64),
        'a'.repeat(65),
      ]) {
        expect(await rejection(tx, () => mk(bad))).not.toBeNull();
      }
      await mk(HASH);
      expect(await rejection(tx, () => mk(HASH))).not.toBeNull();
    });
  });

  it('7b. RefreshSession replacedById: self-reference rejected, requires revokedAt, unique, SET NULL on delete', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const u = await mkUser(tx, c.id, r.id);
      const mk = (extra: Record<string, unknown> = {}) =>
        tx.refreshSession.create({
          data: {
            companyId: c.id,
            userId: u.id,
            tokenHash: uid().padEnd(64, 'b'),
            expiresAt: new Date(Date.now() + 1000),
            ...extra,
          },
        });
      const next = await mk();
      const other = await mk();

      expect(
        await rejection(tx, () => mk({ replacedById: next.id })),
      ).not.toBeNull();
      const old = await mk({ replacedById: next.id, revokedAt: new Date() });
      expect(old.replacedById).toBe(next.id);

      expect(
        await rejection(tx, () =>
          mk({ replacedById: next.id, revokedAt: new Date() }),
        ),
      ).not.toBeNull();

      expect(
        await rejection(tx, () =>
          tx.refreshSession.update({
            where: { id: other.id },
            data: { replacedById: other.id, revokedAt: new Date() },
          }),
        ),
      ).not.toBeNull();

      expect(
        await rejection(tx, () =>
          tx.refreshSession.update({
            where: { id: old.id },
            data: { revokedAt: null },
          }),
        ),
      ).not.toBeNull();

      await tx.refreshSession.delete({ where: { id: next.id } });
      const after = await tx.refreshSession.findUniqueOrThrow({
        where: { id: old.id },
      });
      expect(after.replacedById).toBeNull();
      expect(after.revokedAt).not.toBeNull();
    });
  });

  it('8. role with users cannot be deleted; role without users cascades its permissions', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const held = await mkRole(tx, c.id);
      await mkUser(tx, c.id, held.id);
      expect(
        await rejection(tx, () =>
          tx.companyRole.delete({ where: { id: held.id } }),
        ),
      ).not.toBeNull();

      const free = await mkRole(tx, c.id);
      await tx.rolePermission.create({
        data: { companyId: c.id, roleId: free.id, module: 'TASKS' },
      });
      await tx.companyRole.delete({ where: { id: free.id } });
      expect(
        await tx.rolePermission.count({ where: { roleId: free.id } }),
      ).toBe(0);
    });
  });

  it('9. deleting a Team sets members teamId to null', async () => {
    await withRollback(async (tx) => {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const m = await mkUser(tx, c.id, r.id);
      const team = await tx.team.create({
        data: { companyId: c.id, name: 'Beta', managerId: m.id },
      });
      const member = await mkUser(tx, c.id, r.id, { teamId: team.id });
      await tx.team.delete({ where: { id: team.id } });
      expect(
        (await tx.user.findUniqueOrThrow({ where: { id: member.id } })).teamId,
      ).toBeNull();
    });
  });

  describe('10. PasswordResetToken CHECKs', () => {
    async function setup(
      tx: Parameters<Parameters<typeof withRollback>[0]>[0],
    ) {
      const c = await mkCompany(tx);
      const r = await mkRole(tx, c.id);
      const u = await mkUser(tx, c.id, r.id);
      const now = Date.now();
      const valid = {
        companyId: c.id,
        userId: u.id,
        tokenHash: HASH,
        createdAt: new Date(now),
        expiresAt: new Date(now + 30 * 60_000),
      };
      return { valid };
    }

    it('accepts a valid row', async () => {
      await withRollback(async (tx) => {
        const { valid } = await setup(tx);
        await expect(
          tx.passwordResetToken.create({ data: valid }),
        ).resolves.toBeDefined();
      });
    });

    it('token_hash_format_check rejects a non 64-hex hash', async () => {
      await withRollback(async (tx) => {
        const { valid } = await setup(tx);
        for (const tokenHash of ['abc', 'G'.repeat(64), 'A'.repeat(64)]) {
          const err = await rejection(tx, () =>
            tx.passwordResetToken.create({ data: { ...valid, tokenHash } }),
          );
          expect(err).not.toBeNull();
          expect(String(err!.message)).toMatch(
            /PasswordResetToken_token_hash_format_check|check constraint/i,
          );
        }
      });
    });

    it('expires_after_created_check rejects expiresAt <= createdAt', async () => {
      await withRollback(async (tx) => {
        const { valid } = await setup(tx);
        for (const expiresAt of [
          valid.createdAt,
          new Date(valid.createdAt.getTime() - 1000),
        ]) {
          const err = await rejection(tx, () =>
            tx.passwordResetToken.create({ data: { ...valid, expiresAt } }),
          );
          expect(err).not.toBeNull();
          expect(String(err!.message)).toMatch(
            /PasswordResetToken_expires_after_created_check|check constraint/i,
          );
        }
      });
    });

    it('used_or_revoked_check rejects usedAt and revokedAt together', async () => {
      await withRollback(async (tx) => {
        const { valid } = await setup(tx);
        const both = await rejection(tx, () =>
          tx.passwordResetToken.create({
            data: { ...valid, usedAt: new Date(), revokedAt: new Date() },
          }),
        );
        expect(both).not.toBeNull();
        expect(String(both!.message)).toMatch(
          /PasswordResetToken_used_or_revoked_check|check constraint/i,
        );
        await expect(
          tx.passwordResetToken.create({
            data: { ...valid, usedAt: new Date() },
          }),
        ).resolves.toBeDefined();
        const upd = await rejection(tx, () =>
          tx.passwordResetToken.updateMany({ data: { revokedAt: new Date() } }),
        );
        expect(upd).not.toBeNull();
      });
    });

    it('tokenHash is unique', async () => {
      await withRollback(async (tx) => {
        const { valid } = await setup(tx);
        await tx.passwordResetToken.create({ data: valid });
        expect(
          await rejection(tx, () =>
            tx.passwordResetToken.create({ data: valid }),
          ),
        ).not.toBeNull();
      });
    });
  });
});
