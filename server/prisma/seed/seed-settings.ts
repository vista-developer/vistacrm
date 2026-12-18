import { PrismaClient } from '../../src/generated/prisma/client';
import { DEFAULT_CURRENCY_SETTING } from '../../src/settings/currencies';
import { DEFAULT_VAT_RATE } from '../../src/settings/vat';

/**
 * Runs inside the caller transaction. Creates the CURRENCY and VAT rows only
 * when they are missing and never changes an existing one.
 */
export async function seedSettings(
  tx: Pick<PrismaClient, 'setting'>,
  companyId: string,
): Promise<{ currencyCreated: boolean; vatCreated: boolean }> {
  const currency = await tx.setting.findUnique({
    where: { companyId_key: { companyId, key: 'CURRENCY' } },
    select: { id: true },
  });
  if (!currency) {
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
  }
  const vat = await tx.setting.findUnique({
    where: { companyId_key: { companyId, key: 'VAT' } },
    select: { id: true },
  });
  if (!vat) {
    await tx.setting.create({
      data: { companyId, key: 'VAT', value: { rate: DEFAULT_VAT_RATE } },
    });
  }
  return { currencyCreated: !currency, vatCreated: !vat };
}
