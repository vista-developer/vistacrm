import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../../src/generated/prisma/client';
import { BCRYPT_ROUNDS } from '../../src/common/constants';
import {
  checkPasswordPolicy,
  PASSWORD_RULE_MESSAGES,
} from '../../src/common/password-policy';
import {
  ALL_CAPABILITIES,
  BUILT_IN_ROLES,
  DEFAULT_ROLE_CODE,
  PERMISSION_MODULES,
} from './built-in-roles';
import { seedServices, seedServiceDueRules } from './catalog';
import { seedLeadSources } from './lead-sources';
import { seedPipeline } from './pipeline';
import { seedQuotationTemplates } from './quotation-templates';
import { seedReminderRules } from './seed-reminder-rules';
import { seedSettings } from './seed-settings';

export type SeedEnv = {
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  companyName: string;
  companyTimezone: string;
};

export type SeedSummary = {
  companyId: string;
  companyCreated: boolean;
  roleCodes: string[];
  rolesCreated: number;
  permissionRows: Record<string, number>;
  permissionRowsCreated: number;
  defaultRoleCode: string | null;
  adminEmail: string;
  adminCreated: boolean;
  leadSourcesCreated: number;
  pipelineCreated: boolean;
  currencySettingCreated: boolean;
  vatSettingCreated: boolean;
  servicesCreated: number;
  reminderRulesCreated: number;
  quotationTemplatesCreated: number;
};

/** Validation error whose message is safe to print (names variables, never values). */
export class SeedEnvError extends Error {}

/** Validates and normalizes raw env. Throws naming variables only, never values. */
export function readSeedEnv(source: NodeJS.ProcessEnv): SeedEnv {
  const required = [
    'SEED_ADMIN_EMAIL',
    'SEED_ADMIN_PASSWORD',
    'SEED_ADMIN_NAME',
    'SEED_COMPANY_NAME',
    'SEED_COMPANY_TIMEZONE',
  ];
  const missing = required.filter((k) => !source[k]?.trim());
  if (missing.length > 0) {
    throw new SeedEnvError(
      `Missing required env variable(s): ${missing.join(', ')}`,
    );
  }
  const adminEmail = source.SEED_ADMIN_EMAIL!.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new SeedEnvError('SEED_ADMIN_EMAIL is not a valid email address');
  }
  const adminPassword = source.SEED_ADMIN_PASSWORD!;
  const failedRules = checkPasswordPolicy(adminPassword);
  if (failedRules.length > 0) {
    throw new SeedEnvError(
      `SEED_ADMIN_PASSWORD does not meet the password policy: ${failedRules
        .map((r) => PASSWORD_RULE_MESSAGES[r])
        .join('; ')}`,
    );
  }
  const companyTimezone = source.SEED_COMPANY_TIMEZONE!.trim();
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: companyTimezone });
  } catch {
    throw new SeedEnvError(
      'SEED_COMPANY_TIMEZONE is not a valid IANA time zone',
    );
  }
  return {
    adminEmail,
    adminPassword,
    adminName: source.SEED_ADMIN_NAME!.trim(),
    companyName: source.SEED_COMPANY_NAME!.trim(),
    companyTimezone,
  };
}

export async function runSeed(
  prisma: Pick<PrismaClient, '$transaction'>,
  rawEnv: SeedEnv,
): Promise<SeedSummary> {
  const env: SeedEnv = {
    ...rawEnv,
    adminEmail: rawEnv.adminEmail.trim().toLowerCase(),
  };
  // Validate again so tests that call runSeed directly get the same guarantees.
  readSeedEnv({
    SEED_ADMIN_EMAIL: env.adminEmail,
    SEED_ADMIN_PASSWORD: env.adminPassword,
    SEED_ADMIN_NAME: env.adminName,
    SEED_COMPANY_NAME: env.companyName,
    SEED_COMPANY_TIMEZONE: env.companyTimezone,
  });

  // Hash outside the transaction: bcrypt is CPU-bound and must not hold it open.
  const passwordHash = await bcrypt.hash(env.adminPassword, BCRYPT_ROUNDS);

  return prisma.$transaction(
    async (tx) => {
      // 2. Company (one per deployment)
      let company = await tx.company.findFirst({
        orderBy: { createdAt: 'asc' },
      });
      const companyCreated = !company;
      company ??= await tx.company.create({
        data: { name: env.companyName, timezone: env.companyTimezone },
      });
      const companyId = company.id;

      // 3. Roles
      let rolesCreated = 0;
      const roleIds = new Map<string, string>();
      for (const def of BUILT_IN_ROLES) {
        const existing = await tx.companyRole.findUnique({
          where: {
            companyId_systemRole: { companyId, systemRole: def.code },
          },
        });
        if (existing) {
          const role = existing.isSystem
            ? existing
            : await tx.companyRole.update({
                where: { id: existing.id },
                data: { isSystem: true },
              });
          roleIds.set(def.code, role.id);
        } else {
          const role = await tx.companyRole.create({
            data: {
              companyId,
              code: def.code,
              name: def.name,
              description: def.description,
              systemRole: def.code,
              isSystem: true,
              isDefault: false,
            },
          });
          roleIds.set(def.code, role.id);
          rolesCreated++;
        }
      }

      // 4. Permissions (create only if missing; never overwrite edits)
      let permissionRowsCreated = 0;
      const permissionRows: Record<string, number> = {};
      for (const def of BUILT_IN_ROLES) {
        const roleId = roleIds.get(def.code)!;
        if (!def.matrix) {
          const stray = await tx.rolePermission.count({ where: { roleId } });
          if (stray > 0) {
            console.warn(
              `Warning: ${def.code} has ${stray} permission row(s); ignored (bypass role).`,
            );
          }
          continue;
        }
        for (const module of PERMISSION_MODULES) {
          const row = def.matrix[module];
          const flags = Object.fromEntries(
            ALL_CAPABILITIES.map((c) => [c, row.flags.includes(c)]),
          );
          const exists = await tx.rolePermission.findUnique({
            where: { roleId_module: { roleId, module } },
            select: { id: true },
          });
          if (!exists) {
            await tx.rolePermission.create({
              data: { companyId, roleId, module, scope: row.scope, ...flags },
            });
            permissionRowsCreated++;
          }
        }
      }
      for (const def of BUILT_IN_ROLES) {
        permissionRows[def.code] = await tx.rolePermission.count({
          where: { roleId: roleIds.get(def.code)! },
        });
      }

      // 5. Default role
      let defaultRole = await tx.companyRole.findFirst({
        where: { companyId, isDefault: true },
      });
      if (!defaultRole) {
        defaultRole = await tx.companyRole.update({
          where: { id: roleIds.get(DEFAULT_ROLE_CODE)! },
          data: { isDefault: true },
        });
      }

      // 6. Admin user
      const existingAdmin = await tx.user.findUnique({
        where: { email: env.adminEmail },
        select: { id: true },
      });
      if (!existingAdmin) {
        await tx.user.create({
          data: {
            companyId,
            companyRoleId: roleIds.get('SUPER_ADMIN')!,
            email: env.adminEmail,
            name: env.adminName,
            passwordHash,
            isActive: true,
            passwordSetAt: new Date(),
          },
        });
      }

      const leadSources = await seedLeadSources(tx, companyId);
      const pipeline = await seedPipeline(tx, companyId);
      const settings = await seedSettings(tx, companyId);
      const services = await seedServices(tx, companyId);
      await seedServiceDueRules(tx, companyId);
      const reminderRules = await seedReminderRules(
        tx,
        companyId,
        companyCreated,
      );

      const quotationTemplates = await seedQuotationTemplates(tx, companyId);

      return {
        companyId,
        companyCreated,
        roleCodes: BUILT_IN_ROLES.map((r) => r.code),
        rolesCreated,
        permissionRows,
        permissionRowsCreated,
        defaultRoleCode: defaultRole.code,
        adminEmail: env.adminEmail,
        adminCreated: !existingAdmin,
        leadSourcesCreated: leadSources.created,
        pipelineCreated: pipeline.created,
        currencySettingCreated: settings.currencyCreated,
        vatSettingCreated: settings.vatCreated,
        servicesCreated: services.created,
        reminderRulesCreated: reminderRules.created,
        quotationTemplatesCreated: quotationTemplates.created,
      };
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
