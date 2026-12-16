import { PrismaClient } from '../../src/generated/prisma/client';
import { DEFAULT_CURRENCY_SETTING } from '../../src/settings/currencies';

/**
 * Runs inside the caller transaction. Creates the CURRENCY row only when it is
 * missing and never changes an existing one.
 */
export async function seedSettings(
  tx: Pick<PrismaClient, 'setting'>,
  companyId: string,
): Promise<{ currencyCreated: boolean }> {
  const existing = await tx.setting.findUnique({
    where: { companyId_key: { companyId, key: 'CURRENCY' } },
    select: { id: true },
  });
  if (existing) return { currencyCreated: false };
  await tx.setting.create({
    data: {
      companyId,
      key: 'CURRENCY',
      value: {
        default: DEFAULT_CURRENCY_SETTING.default,
        active: [...DEFAULT_CURRENCY_SETTING.active],
      },
    },
  });
  return { currencyCreated: true };
}
