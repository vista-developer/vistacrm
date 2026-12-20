/* eslint-disable @typescript-eslint/no-unused-vars */
import { randomUUID } from 'node:crypto';
import {
  parseBlocks,
  parseTemplateContent,
  readQuotationContent,
  type TemplateContent,
  type TemplateSection,
} from './content';

function section(
  kind: TemplateSection['kind'],
  extra: Partial<TemplateSection> = {},
): TemplateSection {
  return {
    id: randomUUID(),
    kind,
    enabled: true,
    title: null,
    newPage: false,
    blocks: [],
    packageIds: [],
    ...extra,
  };
}

function content(sections: TemplateSection[] = []): TemplateContent {
  return {
    schema: 1,
    cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    defaults: { serviceTitle: null, contractPeriod: null },
    sections: [section('COVER'), ...sections, section('PRICING')],
  };
}

const paragraph = (text: string) => ({ type: 'paragraph' as const, text });

function issuesOf(value: unknown): Record<string, string> {
  const result = parseTemplateContent(value);
  if (result.ok) return {};
  return Object.fromEntries(result.issues.map((i) => [i.path, i.message]));
}

describe('parseTemplateContent: what is accepted', () => {
  it('accepts a minimal template and returns the cleaned value', () => {
    const value = content([section('INTRO', { blocks: [paragraph('Hi')] })]);
    const result = parseTemplateContent(value);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.sections).toHaveLength(3);
  });

  it('accepts every block type', () => {
    const blocks = [
      { type: 'heading', level: 2, text: 'H' },
      paragraph('P **b** ==h== {client}'),
      { type: 'bullets', items: ['a', 'b'] },
      { type: 'numbered', items: ['a'], start: 3 },
      { type: 'labelled', items: [{ label: 'Term', text: 'Text' }] },
      {
        type: 'table',
        columns: ['A', 'B'],
        rows: [['1', '2']],
        numbered: true,
      },
      { type: 'pageBreak' },
    ];
    expect(
      parseTemplateContent(content([section('CUSTOM', { blocks } as never)]))
        .ok,
    ).toBe(true);
  });

  it('cleans text: CRLF to LF, tabs to spaces, control characters removed', () => {
    const result = parseTemplateContent(
      content([section('INTRO', { blocks: [paragraph('a\r\nb\tc\u0000d')] })]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.sections[1]?.blocks[0]).toEqual({
        type: 'paragraph',
        text: 'a\nb cd',
      });
    }
  });
});

describe('parseTemplateContent: refusals carry the exact path', () => {
  it('refuses a non-object and a wrong schema version', () => {
    expect(issuesOf(null)).toHaveProperty('content');
    expect(issuesOf({ ...content(), schema: 2 })).toHaveProperty([
      'content.schema',
    ]);
  });

  it('refuses extra and missing keys', () => {
    expect(issuesOf({ ...content(), extra: 1 })).toHaveProperty([
      'content.extra',
    ]);
    const { cover: _cover, ...rest } = content();
    expect(issuesOf(rest)).toHaveProperty(['content.cover']);
  });

  it('points at the block and the item with dot and bracket paths', () => {
    const value = content([
      section('SCOPE', {
        blocks: [
          paragraph('ok'),
          paragraph('ok'),
          { type: 'bullets', items: ['a', 'b', 7] } as never,
        ],
      }),
    ]);
    // The scope is the second section: index 1.
    expect(issuesOf(value)).toHaveProperty([
      'content.sections[1].blocks[2].items[2]',
    ]);
  });

  it('points at a table cell', () => {
    const value = content([
      section('CUSTOM', {
        blocks: [
          {
            type: 'table',
            columns: ['A', 'B'],
            rows: [['1', '2'], ['3']],
            numbered: false,
          } as never,
        ],
      }),
    ]);
    expect(Object.keys(issuesOf(value))).toEqual([
      'content.sections[1].blocks[0].rows[1]',
    ]);
  });

  it.each([
    ['an unknown block type', { type: 'script', text: 'x' }],
    ['an html block', { type: 'html', html: '<b>x</b>' }],
    [
      'a paragraph with an extra key',
      { type: 'paragraph', text: 'x', style: 'color:red' },
    ],
    ['a heading level 4', { type: 'heading', level: 4, text: 'x' }],
    ['an empty paragraph', { type: 'paragraph', text: '' }],
    [
      'a numbered list start of 0',
      { type: 'numbered', items: ['a'], start: 0 },
    ],
    [
      'a numbered list start of 1000',
      { type: 'numbered', items: ['a'], start: 1000 },
    ],
    ['an empty bullet list', { type: 'bullets', items: [] }],
    [
      'a table with no rows',
      { type: 'table', columns: ['A'], rows: [], numbered: false },
    ],
    [
      'a table with 7 columns',
      {
        type: 'table',
        columns: ['1', '2', '3', '4', '5', '6', '7'],
        rows: [['1', '2', '3', '4', '5', '6', '7']],
        numbered: false,
      },
    ],
    ['a pageBreak with text', { type: 'pageBreak', text: 'x' }],
    [
      'a paragraph over 5000 characters',
      { type: 'paragraph', text: 'x'.repeat(5001) },
    ],
    [
      'a heading with a line break',
      { type: 'heading', level: 1, text: 'a\nb' },
    ],
    [
      'a labelled item with no label',
      { type: 'labelled', items: [{ label: '', text: 'x' }] },
    ],
  ])('refuses %s', (_name, block) => {
    const issues = issuesOf(
      content([section('CUSTOM', { blocks: [block] } as never)]),
    );
    expect(
      Object.keys(issues).some((p) =>
        p.startsWith('content.sections[1].blocks[0]'),
      ),
    ).toBe(true);
  });

  it('refuses more than 60 blocks in a text section, and more than 10 in a fixed-part one', () => {
    const many = Array.from({ length: 61 }, () => paragraph('x'));
    expect(
      issuesOf(content([section('SCOPE', { blocks: many })])),
    ).toHaveProperty(['content.sections[1].blocks']);
    const eleven = Array.from({ length: 11 }, () => paragraph('x'));
    expect(
      issuesOf(content([section('SIGNATURE', { blocks: eleven })])),
    ).toHaveProperty(['content.sections[1].blocks']);
  });

  it('refuses more than 20 sections, and more than 8 custom ones', () => {
    const nine = Array.from({ length: 9 }, () => section('CUSTOM'));
    expect(issuesOf(content(nine))).toHaveProperty(['content.sections']);
    const twenty = Array.from({ length: 20 }, () =>
      section('CUSTOM', { enabled: true }),
    );
    expect(issuesOf(content(twenty))).toHaveProperty(['content.sections']);
  });

  it('needs the cover first, one section of each kind, and an enabled pricing section', () => {
    const lateCover = content([section('INTRO')]);
    lateCover.sections.splice(2, 0, section('COVER'));
    expect(Object.keys(issuesOf(lateCover)).join()).toContain(
      'content.sections[2]',
    );
    expect(
      issuesOf(content([section('INTRO'), section('INTRO')])),
    ).toHaveProperty(['content.sections']);
    const noPricing = content();
    noPricing.sections = noPricing.sections.filter((s) => s.kind !== 'PRICING');
    expect(issuesOf(noPricing)).toHaveProperty(['content.sections']);
    const off = content();
    off.sections = off.sections.map((s) =>
      s.kind === 'PRICING' ? { ...s, enabled: false } : s,
    );
    expect(Object.keys(issuesOf(off))[0]).toMatch(/\.enabled$/);
  });

  it('refuses a duplicate or non-v4 section id', () => {
    const a = section('INTRO');
    const dup = content([a, section('ABOUT', { id: a.id })]);
    expect(Object.keys(issuesOf(dup)).join()).toContain('.id');
    expect(
      Object.keys(issuesOf(content([section('INTRO', { id: 'abc' })]))).join(),
    ).toContain('.id');
  });

  it('refuses a cover title, and packageIds outside the packages section', () => {
    const cover = content();
    cover.sections[0] = {
      ...cover.sections[0],
      title: 'Cover',
    };
    expect(issuesOf(cover)).toHaveProperty(['content.sections[0].title']);
    expect(
      issuesOf(content([section('INTRO', { packageIds: [randomUUID()] })])),
    ).toHaveProperty(['content.sections[1].packageIds']);
  });

  it('refuses more than 4 or duplicate packages', () => {
    const ids = Array.from({ length: 5 }, () => randomUUID());
    expect(
      issuesOf(content([section('PACKAGES', { packageIds: ids })])),
    ).toHaveProperty(['content.sections[1].packageIds']);
    const id = randomUUID();
    expect(
      issuesOf(content([section('PACKAGES', { packageIds: [id, id] })])),
    ).toHaveProperty(['content.sections[1].packageIds[1]']);
  });

  it('refuses a template over 90 kB of content', () => {
    const big = Array.from({ length: 6 }, () =>
      section('CUSTOM', {
        blocks: Array.from({ length: 10 }, () => paragraph('x'.repeat(4000))),
      }),
    );
    expect(issuesOf(content(big))).toHaveProperty('content');
  });

  it('refuses a stored "packages" list on a template (only a quotation carries them)', () => {
    const value = content([section('PACKAGES')]);
    (value.sections[1] as unknown as Record<string, unknown>)['packages'] = [];
    expect(Object.keys(issuesOf(value)).join()).toContain('packages');
  });
});

describe('parseBlocks (a quotation text override)', () => {
  it('reports paths under the given name', () => {
    const result = parseBlocks(
      [paragraph('ok'), { type: 'paragraph', text: 5 }],
      'intro',
    );
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.issues.map((i) => i.path)).toEqual(['intro[1].text']);
  });

  it('accepts an empty list and refuses a non-list', () => {
    expect(parseBlocks([], 'terms').ok).toBe(true);
    expect(parseBlocks('text', 'terms').ok).toBe(false);
  });

  it('refuses more than 60 blocks', () => {
    expect(
      parseBlocks(
        Array.from({ length: 61 }, () => paragraph('x')),
        'scope',
      ).ok,
    ).toBe(false);
  });
});

describe('readQuotationContent', () => {
  const stored = () => ({
    schema: 1,
    template: {
      id: randomUUID(),
      name: 'Classic',
      numberPrefix: null,
      primaryColor: '#1E9E4F',
      accentColor: '#0B3C5D',
      pricingStyle: 'SIMPLE',
      cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    },
    fields: { serviceTitle: null, contractPeriod: null },
    sections: content().sections,
    frozen: null,
  });

  it('reads what the service wrote', () => {
    expect(readQuotationContent(stored())).not.toBeNull();
  });

  it('reads a frozen copy', () => {
    const value = {
      ...stored(),
      frozen: {
        seller: {
          legalName: 'Vista',
          addressLines: ['A'],
          trn: null,
          phone: null,
          email: null,
          website: null,
          additionalPhones: [],
        },
        client: { name: 'C', city: null, country: 'AE' },
        issuedOn: '2026-12-20',
      },
    };
    expect(readQuotationContent(value)?.frozen?.issuedOn).toBe('2026-12-20');
  });

  it.each([
    ['null', null],
    ['a wrong schema', { ...stored(), schema: 2 }],
    [
      'a colour that is not hex (it is written into CSS)',
      {
        ...stored(),
        template: { ...stored().template, primaryColor: 'red;}</style>' },
      },
    ],
    [
      'an unknown pricing style',
      {
        ...stored(),
        template: { ...stored().template, pricingStyle: 'FANCY' },
      },
    ],
    [
      'a bad frozen date',
      {
        ...stored(),
        frozen: { seller: {}, client: {}, issuedOn: 'yesterday' },
      },
    ],
    ['no sections', { ...stored(), sections: [] }],
  ])('treats %s as damage (null)', (_name, value) => {
    expect(readQuotationContent(value)).toBeNull();
  });
});
