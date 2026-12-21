import { createHash } from 'node:crypto';
import { renderDocumentHtml } from './render-document';
import { SAMPLE_CLIENT } from './sample-view';
import type { DocumentView } from './types';
import { withFreshIds } from '../quotation-templates/quotation-snapshot';
import { STANDARD_TEMPLATES } from '../quotation-templates/standard-templates';

/** Plan 20, 5.1: the renderer additions must not change a quotation by one byte. The hash is of the 12 views rendered before the change. */
const PINNED =
  '934b11be2b7af05dbb989bc78cc411aebc846124bd6181b45efb1ca97010e6fd';

it('renders quotations byte-identical to before proformas existed', () => {
  const out: Record<string, string> = {};
  for (const template of STANDARD_TEMPLATES) {
    for (const style of ['SIMPLE', 'DETAILED'] as const) {
      for (const wm of ['DRAFT', 'PREVIEW', null] as const) {
        const content = withFreshIds(template.content);
        const sections = content.sections.map((s, i) => ({
          ...s,
          id: `s${i}`,
        }));
        const view: DocumentView = {
          label: 'QUOTATION',
          number: 'VAT/2026/12/204',
          version: 2,
          issuedOn: '2026-12-20',
          validUntil: '2027-01-19',
          watermark: wm,
          currency: 'AED',
          billingInterval: 'MONTHLY',
          seller: {
            legalName: 'Vista',
            addressLines: ['A', 'B'],
            trn: '1234',
            phone: '+971500000000',
            additionalPhones: [],
            email: 'a@b.c',
            website: null,
          },
          client: { ...SAMPLE_CLIENT },
          theme: {
            primaryColor: template.primaryColor,
            accentColor: template.accentColor,
            pricingStyle: style,
          },
          cover: content.cover,
          fields: content.defaults,
          images: {
            logo: 'i1',
            cover: 'i2',
            watermark: 'i3',
            clientLogos: null,
            footerStrip: 'i4',
            qrCode: 'i5',
          },
          sections,
          lines: [
            {
              name: 'Acc & <b>',
              description: 'd',
              includes: null,
              quantity: '1.00',
              unitPrice: '2000.00',
              vatMode: 'ADDED',
              discount: '100.00',
              net: '1900.00',
              vat: '95.00',
              total: '1995.00',
            },
            {
              name: 'VAT',
              description: null,
              includes: null,
              quantity: '2.00',
              unitPrice: '500.00',
              vatMode: 'ADDED',
              discount: '0.00',
              net: '1000.00',
              vat: '50.00',
              total: '1050.00',
            },
          ],
          totals: {
            vatRate: '5.00',
            subtotal: '2900.00',
            discountTotal: '100.00',
            vatAmount: '145.00',
            total: '3045.00',
          },
        };
        out[`${template.name}-${style}-${String(wm)}`] =
          renderDocumentHtml(view);
      }
    }
  }
  const hash = createHash('sha256').update(JSON.stringify(out)).digest('hex');
  expect(hash).toBe(PINNED);
});
