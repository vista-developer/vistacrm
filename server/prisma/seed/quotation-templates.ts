import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import { STANDARD_TEMPLATES } from './standard-templates';

const TERMS_PARAGRAPH_MAX = 5000;

/** lower(collapsed name), the same rule the service uses for QuotationTemplate.normalizedName. */
function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Runs inside the caller transaction. Inserts the two standard templates only when the company has
 * no QuotationTemplate row at all (archived included), so a template the firm renamed, archived or
 * changed never comes back and a second run adds nothing. No images are seeded.
 *
 * If the company's QUOTATIONS setting still holds the old plain-text `terms`, that text becomes a last
 * paragraph of the default template's Terms section (the setting parser drops it on the next save).
 */
export async function seedQuotationTemplates(
  tx: Pick<PrismaClient, 'quotationTemplate' | 'setting'>,
  companyId: string,
): Promise<{ created: number }> {
  const existing = await tx.quotationTemplate.count({ where: { companyId } });
  if (existing > 0) return { created: 0 };

  const setting = await tx.setting.findUnique({
    where: { companyId_key: { companyId, key: 'QUOTATIONS' } },
    select: { value: true },
  });
  const oldValue = setting?.value;
  const oldTerms =
    oldValue !== null &&
    typeof oldValue === 'object' &&
    !Array.isArray(oldValue) &&
    typeof oldValue.terms === 'string'
      ? oldValue.terms.trim().slice(0, TERMS_PARAGRAPH_MAX)
      : '';

  for (const template of STANDARD_TEMPLATES) {
    const sections = template.content.sections.map((s) => {
      const blocks: unknown[] = [...s.blocks];
      if (template.isDefault && s.kind === 'TERMS' && oldTerms !== '') {
        blocks.push({ type: 'paragraph', text: oldTerms });
      }
      return { id: randomUUID(), ...s, blocks };
    });
    await tx.quotationTemplate.create({
      data: {
        companyId,
        name: template.name,
        normalizedName: normalizeName(template.name),
        description: template.description,
        isDefault: template.isDefault,
        numberPrefix: template.numberPrefix,
        primaryColor: template.primaryColor,
        accentColor: template.accentColor,
        pricingStyle: template.pricingStyle,
        content: { ...template.content, sections } as Prisma.InputJsonValue,
        createdById: null,
      },
    });
  }
  return { created: STANDARD_TEMPLATES.length };
}
