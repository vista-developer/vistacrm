import { parseTemplateContent } from '../document-html/content';
import { renderDocumentHtml } from '../document-html/render-document';
import { SAMPLE_CLIENT } from '../document-html/sample-view';
import type { DocumentView } from '../document-html/types';
import { withFreshIds } from './quotation-snapshot';
import { STANDARD_TEMPLATES } from './standard-templates';

describe('STANDARD_TEMPLATES', () => {
  it('has two templates and exactly one default', () => {
    expect(STANDARD_TEMPLATES).toHaveLength(2);
    expect(STANDARD_TEMPLATES.filter((t) => t.isDefault)).toHaveLength(1);
  });

  it('has unique names, a valid prefix and valid colours', () => {
    const names = STANDARD_TEMPLATES.map((t) => t.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const template of STANDARD_TEMPLATES) {
      expect(template.numberPrefix).toMatch(/^[A-Z0-9]{1,10}$/);
      expect(template.primaryColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(template.accentColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(template.name.length).toBeLessThanOrEqual(100);
      expect(template.description.length).toBeLessThanOrEqual(300);
    }
  });

  it.each(STANDARD_TEMPLATES.map((t) => [t.name, t] as const))(
    '%s passes the same checks as a saved template (limits, section rules, block types)',
    (_name, template) => {
      const result = parseTemplateContent(withFreshIds(template.content));
      expect(result.ok).toBe(true);
      if (!result.ok) {
        throw new Error(JSON.stringify(result.issues.slice(0, 5)));
      }
      const kinds = result.value.sections.map((s) => s.kind);
      expect(kinds[0]).toBe('COVER');
      expect(kinds).toContain('PRICING');
      expect(
        result.value.sections.find((s) => s.kind === 'PRICING')?.enabled,
      ).toBe(true);
    },
  );

  it('uses no real client name, and no file path or image', () => {
    const json = JSON.stringify(STANDARD_TEMPLATES);
    expect(json).not.toMatch(/Belhaus|KLEOM/i);
    expect(json).not.toMatch(/\.(png|jpe?g)\b/i);
  });

  it('gives every section a new id on every copy, so no two quotations share ids', () => {
    const [template] = STANDARD_TEMPLATES;
    if (template === undefined) throw new Error('no template');
    const a = withFreshIds(template.content).sections.map((s) => s.id);
    const b = withFreshIds(template.content).sections.map((s) => s.id);
    expect(new Set(a).size).toBe(a.length);
    expect(a.some((id) => b.includes(id))).toBe(false);
  });

  it.each(STANDARD_TEMPLATES.map((t) => [t.name, t] as const))(
    '%s renders to HTML with the sample client and no images',
    (_name, template) => {
      const content = withFreshIds(template.content);
      const view: DocumentView = {
        label: 'QUOTATION',
        number: 'VAT/2026/12/204',
        version: 1,
        issuedOn: '2026-12-20',
        validUntil: '2027-01-19',
        watermark: 'PREVIEW',
        currency: 'AED',
        billingInterval: 'MONTHLY',
        seller: {
          legalName: 'Vista',
          addressLines: [],
          trn: null,
          phone: null,
          additionalPhones: [],
          email: null,
          website: null,
        },
        client: { ...SAMPLE_CLIENT },
        theme: {
          primaryColor: template.primaryColor,
          accentColor: template.accentColor,
          pricingStyle: template.pricingStyle,
        },
        cover: content.cover,
        fields: content.defaults,
        images: {
          logo: null,
          cover: null,
          watermark: null,
          clientLogos: null,
          footerStrip: null,
          qrCode: null,
        },
        sections: content.sections,
        lines: [],
        totals: {
          vatRate: '5.00',
          subtotal: '0.00',
          discountTotal: '0.00',
          vatAmount: '0.00',
          total: '0.00',
        },
      };
      const html = renderDocumentHtml(view);
      expect(html).toContain('Costing and Structure');
      expect(html).not.toMatch(/<script/i);
    },
  );
});
