import { randomUUID } from 'node:crypto';
import type {
  PackageSnapshot,
  QuotationContent,
  TemplateContent,
  TemplateSection,
} from '../document-html/content';
import {
  buildQuotationContent,
  copyForRevision,
  slotIds,
  withFreshIds,
  withPackages,
  type SnapshotTemplate,
} from './quotation-snapshot';

const section = (
  kind: TemplateSection['kind'],
  extra: Partial<TemplateSection> = {},
): TemplateSection => ({
  id: randomUUID(),
  kind,
  enabled: true,
  title: null,
  newPage: false,
  blocks: [],
  packageIds: [],
  ...extra,
});

const packages: PackageSnapshot[] = [
  {
    id: randomUUID(),
    name: 'Starter',
    tagline: null,
    lines: [],
    price: '1,200.00',
  },
];

function template(): SnapshotTemplate {
  const content: TemplateContent = {
    schema: 1,
    cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    defaults: { serviceTitle: 'Default service', contractPeriod: '12 months' },
    sections: [
      section('COVER'),
      section('INTRO', { blocks: [{ type: 'paragraph', text: 'Hello' }] }),
      section('PACKAGES', { packageIds: [randomUUID()] }),
      section('PRICING'),
    ],
  };
  return {
    id: randomUUID(),
    name: 'Classic',
    numberPrefix: 'VAT',
    primaryColor: '#1E9E4F',
    accentColor: '#0B3C5D',
    pricingStyle: 'DETAILED',
    content,
  };
}

describe('buildQuotationContent', () => {
  it('copies the template meta, defaults and sections and starts unfrozen', () => {
    const t = template();
    const content = buildQuotationContent(t, new Map(), null);
    expect(content.schema).toBe(1);
    expect(content.template).toEqual({
      id: t.id,
      name: 'Classic',
      numberPrefix: 'VAT',
      primaryColor: '#1E9E4F',
      accentColor: '#0B3C5D',
      pricingStyle: 'DETAILED',
      cover: t.content.cover,
    });
    expect(content.fields).toEqual({
      serviceTitle: 'Default service',
      contractPeriod: '12 months',
    });
    expect(content.sections.map((s) => s.id)).toEqual(
      t.content.sections.map((s) => s.id),
    );
    expect(content.frozen).toBeNull();
  });

  it('is a deep copy: editing the quotation never touches the template', () => {
    const t = template();
    const content = buildQuotationContent(t, new Map(), null);
    const intro = content.sections.find((s) => s.kind === 'INTRO');
    if (intro === undefined) throw new Error('no intro');
    intro.blocks.push({ type: 'paragraph', text: 'Added' });
    content.template.cover.serviceLabel = 'Changed';
    expect(t.content.sections[1]?.blocks).toHaveLength(1);
    expect(t.content.cover.serviceLabel).toBe('Service :-');
  });

  it('puts the resolved packages on the packages section only', () => {
    const t = template();
    const pkgSection = t.content.sections[2];
    if (pkgSection === undefined) throw new Error('no section');
    const content = buildQuotationContent(
      t,
      new Map([[pkgSection.id, packages]]),
      null,
    );
    expect(
      content.sections.find((s) => s.kind === 'PACKAGES')?.packages,
    ).toEqual(packages);
    expect(content.sections.find((s) => s.kind === 'INTRO')).not.toHaveProperty(
      'packages',
    );
  });

  it('gives a packages section with nothing resolved an empty list', () => {
    const content = buildQuotationContent(template(), new Map(), null);
    expect(
      content.sections.find((s) => s.kind === 'PACKAGES')?.packages,
    ).toEqual([]);
  });

  it('keeps the quotation fields where it has them and takes the defaults where it has none', () => {
    const content = buildQuotationContent(template(), new Map(), {
      serviceTitle: 'Mine',
      contractPeriod: null,
    });
    expect(content.fields).toEqual({
      serviceTitle: 'Mine',
      contractPeriod: '12 months',
    });
  });
});

describe('withPackages', () => {
  it('replaces the packages and nothing else, and does not change the input', () => {
    const t = template();
    const content = buildQuotationContent(t, new Map(), null);
    const pkgSection = content.sections.find((s) => s.kind === 'PACKAGES');
    if (pkgSection === undefined) throw new Error('no section');
    const next = withPackages(content, new Map([[pkgSection.id, packages]]));
    expect(next.sections.find((s) => s.kind === 'PACKAGES')?.packages).toEqual(
      packages,
    );
    expect(pkgSection.packages).toEqual([]);
    expect(next.fields).toEqual(content.fields);
  });
});

describe('copyForRevision', () => {
  it('is a deep copy with frozen reset', () => {
    const content: QuotationContent = {
      ...buildQuotationContent(template(), new Map(), null),
      frozen: {
        seller: {
          legalName: 'X',
          addressLines: [],
          trn: null,
          phone: null,
          email: null,
          website: null,
          additionalPhones: [],
        },
        client: { name: 'C', city: null, country: null },
        issuedOn: '2026-12-20',
      },
    };
    const copy = copyForRevision(content);
    expect(copy.frozen).toBeNull();
    expect(content.frozen).not.toBeNull();
    copy.sections[1]?.blocks.push({ type: 'pageBreak' });
    expect(content.sections[1]?.blocks).toHaveLength(1);
  });
});

describe('slotIds and withFreshIds', () => {
  it('maps the five columns to the slots', () => {
    expect(
      slotIds({
        coverImageId: 'a',
        watermarkImageId: null,
        clientLogosImageId: 'c',
        footerStripImageId: null,
        qrCodeImageId: 'e',
      }),
    ).toEqual({
      cover: 'a',
      watermark: null,
      clientLogos: 'c',
      footerStrip: null,
      qrCode: 'e',
    });
  });

  it('withFreshIds keeps everything but the ids', () => {
    const t = template();
    const copy = withFreshIds(t.content);
    expect(copy.sections.map((s) => s.kind)).toEqual(
      t.content.sections.map((s) => s.kind),
    );
    expect(copy.sections.map((s) => s.id)).not.toEqual(
      t.content.sections.map((s) => s.id),
    );
    expect(copy.defaults).toEqual(t.content.defaults);
  });
});
