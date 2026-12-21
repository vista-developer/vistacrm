import { randomUUID } from 'node:crypto';
import { inlineAssets } from './assets';
import type { TemplateBlock, TemplateSection } from './content';
import { internationalPhone } from './phone';
import { DOCUMENT_CSP, renderDocumentHtml } from './render-document';
import type { DocumentView } from './types';

/**
 * Adversarial text in every field the renderer prints: script, event
 * handlers, javascript: and remote URLs, quote breaking, CSS and tag
 * injection. The HTML must come out inert (plan 19a, 5.4).
 */
const PAYLOADS = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' onmouseover='alert(1)",
  '<a href="javascript:alert(1)">click</a>',
  'javascript:alert(document.cookie)',
  'https://evil.example/steal.png',
  '<img src="https://evil.example/p.gif">',
  '</style><script>alert(1)</script>',
  '<svg onload=alert(1)>',
  '<iframe src="https://evil.example"></iframe>',
  '<form action="https://evil.example"><input></form>',
  'url(https://evil.example/x.png)',
  '@import "https://evil.example/a.css";',
  '**<script>x</script>** ==<b onclick=x>==',
  '{client}{company}{service}<u>',
];

const id = () => randomUUID();
function section(
  kind: TemplateSection['kind'],
  extra: Partial<TemplateSection> = {},
) {
  return {
    id: id(),
    kind,
    enabled: true,
    title: null,
    newPage: false,
    blocks: [] as TemplateBlock[],
    packageIds: [] as string[],
    ...extra,
  };
}

function hostileView(p: string, pricing: 'SIMPLE' | 'DETAILED'): DocumentView {
  const blocks: TemplateBlock[] = [
    { type: 'heading', level: 2, text: p },
    { type: 'paragraph', text: `${p}\n${p} {client} {attention} {service}` },
    { type: 'bullets', items: [p, `{company} ${p}`] },
    { type: 'numbered', items: [p], start: 1 },
    { type: 'labelled', items: [{ label: p, text: `${p} {number}` }] },
    { type: 'table', columns: [p, p], rows: [[p, p]], numbered: true },
  ];
  const sections = [
    section('COVER', { title: p }),
    section('INTRO', { title: p, blocks }),
    section('ABOUT', { title: p, blocks }),
    section('CLIENTS', { title: p, blocks }),
    section('SCOPE', { title: p, blocks }),
    section('PRICING', { title: p, blocks }),
    {
      ...section('PACKAGES', { title: p, blocks }),
      packages: [
        {
          id: id(),
          name: p,
          tagline: p,
          price: p,
          lines: [{ name: p, included: true, note: p }],
        },
      ],
    },
    section('TERMS', { title: p, blocks }),
    section('RESPONSIBILITIES', { title: p, blocks }),
    section('SIGNATURE', { title: p, blocks }),
    section('CUSTOM', { title: p, blocks }),
  ];
  return {
    label: p,
    number: p,
    version: 2,
    issuedOn: '2026-12-20',
    validUntil: '2027-01-19',
    watermark: 'DRAFT',
    currency: p,
    billingInterval: 'MONTHLY',
    seller: {
      legalName: p,
      addressLines: [p, p],
      trn: p,
      phone: p,
      additionalPhones: [p],
      email: p,
      website: p,
    },
    client: { name: p, attention: p, city: p, country: p },
    theme: {
      primaryColor: '#1E9E4F',
      accentColor: '#0B3D5C',
      pricingStyle: pricing,
    },
    cover: { submittedToLabel: p, serviceLabel: p },
    fields: { serviceTitle: p, contractPeriod: p },
    images: {
      logo: id(),
      cover: id(),
      watermark: id(),
      clientLogos: id(),
      footerStrip: id(),
      qrCode: id(),
    },
    sections,
    lines: [
      {
        name: p,
        description: p,
        includes: [{ name: p, included: true, note: p }],
        quantity: '1.00',
        unitPrice: '1.00',
        vatMode: 'ADDED',
        discount: '0.00',
        net: '1.00',
        vat: '0.05',
        total: '1.05',
      },
    ],
    totals: {
      vatRate: '5.00',
      subtotal: '1.00',
      discountTotal: '0.00',
      vatAmount: '0.05',
      total: '1.05',
    },
  };
}

/** Every tag in the document with its attributes (text is escaped, so `<` only opens real tags). */
function tags(html: string): { name: string; attrs: string }[] {
  const body = html.replace(/<style>[\s\S]*?<\/style>/g, '');
  return [...body.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g)].map((m) => ({
    name: (m[1] ?? '').toLowerCase(),
    attrs: m[2] ?? '',
  }));
}

describe('renderDocumentHtml: inert output for hostile text in every field', () => {
  it.each(
    PAYLOADS.flatMap((p) =>
      (['SIMPLE', 'DETAILED'] as const).map((s) => [p, s] as const),
    ),
  )('payload %j (%s pricing)', (payload, pricing) => {
    const html = renderDocumentHtml(hostileView(payload, pricing));
    const all = tags(html);
    const allowed = new Set([
      'html',
      'head',
      'meta',
      'title',
      'body',
      'div',
      'span',
      'p',
      'br',
      'strong',
      'h1',
      'h2',
      'h3',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'img',
      'svg',
      'path',
      'g',
      'defs',
      'lineargradient',
      'stop',
      'clippath',
      'rect',
      'circle',
      'polygon',
      'polyline',
      'line',
      'ellipse',
      'mask',
      'section',
      'header',
      'footer',
      'main',
      'em',
      'b',
      'i',
      'small',
      'hr',
      'dl',
      'dt',
      'dd',
      'article',
      'colgroup',
      'col',
      'style',
    ]);
    // No tag the renderer does not own ever appears.
    for (const tag of all) {
      expect([tag.name, allowed.has(tag.name)]).toEqual([tag.name, true]);
      // No event handler, no link target, no remote or script URL in any attribute.
      expect(tag.attrs).not.toMatch(/\son[a-z]+\s*=/i);
      expect(tag.attrs).not.toMatch(
        /\b(?:href|action|formaction|xlink:href)\s*=/i,
      );
      expect(tag.attrs).not.toMatch(/javascript:/i);
      expect(tag.attrs).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
      if (tag.name === 'img') {
        expect(tag.attrs).toMatch(/\bsrc="asset:brand-image\/[0-9a-f-]{36}"/);
      }
    }
    expect(html).not.toMatch(
      /<(script|iframe|object|embed|form|input|link|base|a)\b/i,
    );
    const css = (html.match(/<style>([\s\S]*?)<\/style>/) ?? [])[1] ?? '';
    expect(css).not.toMatch(/@import/i);
    expect(css).not.toMatch(/url\(\s*["']?(?!asset:font\/)/i);
    expect(css).not.toContain(payload);
    // The CSP is present exactly once and is the strict one.
    expect(html.split('Content-Security-Policy').length - 1).toBe(1);
    expect(html).toContain(DOCUMENT_CSP.replace(/'/g, '&#39;'));
    // Inlining assets adds data URIs only, never a remote URL.
    const inlined = inlineAssets(html, (ref) =>
      ref.kind === 'font'
        ? 'data:font/ttf;base64,AA'
        : 'data:image/png;base64,AA',
    );
    expect(inlined).not.toMatch(/(?:src|href)\s*=\s*"https?:/i);
    const inlinedCss =
      (inlined.match(/<style>([\s\S]*?)<\/style>/) ?? [])[1] ?? '';
    expect(inlinedCss).not.toMatch(/url\(\s*["']?https?:/i);
  });

  it('escaped text keeps its characters visible (nothing is dropped, nothing is parsed)', () => {
    const html = renderDocumentHtml(
      hostileView('<b onclick=x>hi</b> & "q"', 'SIMPLE'),
    );
    expect(html).toContain(
      '&lt;b onclick=x&gt;hi&lt;/b&gt; &amp; &quot;q&quot;',
    );
  });

  it('a placeholder value is escaped and never read as a mark or a placeholder again', () => {
    const view = hostileView('x', 'SIMPLE');
    view.client.name = '**<script>**{company}';
    view.sections = [
      section('COVER'),
      section('INTRO', {
        blocks: [{ type: 'paragraph', text: 'Dear {client}, from {company}' }],
      }),
      section('PRICING'),
    ];
    view.seller.legalName = '==Evil== <i>';
    const html = renderDocumentHtml(view);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('Dear **&lt;script&gt;**{company}');
    expect(html).toContain('from ==Evil== &lt;i&gt;');
    expect(html).not.toContain('<strong>&lt;script');
  });
});

describe('renderDocumentHtml: colours', () => {
  const themed = (primary: string, accent: string): DocumentView => {
    const view = hostileView('x', 'SIMPLE');
    view.theme = {
      primaryColor: primary,
      accentColor: accent,
      pricingStyle: 'SIMPLE',
    };
    return view;
  };

  it.each([
    'red',
    '#abc',
    '#1e9e4f',
    '#1E9E4FAA',
    '#1E9E4',
    'rgb(0,0,0)',
    'url(https://evil.example)',
    '#1E9E4F;}</style><script>',
    '',
    ' #1E9E4F',
  ])('refuses %j as the primary colour and as the accent colour', (bad) => {
    expect(() => renderDocumentHtml(themed(bad, '#0B3D5C'))).toThrow();
    expect(() => renderDocumentHtml(themed('#1E9E4F', bad))).toThrow();
  });

  it('writes the two colours only as CSS custom properties', () => {
    const html = renderDocumentHtml(themed('#12AB34', '#654321'));
    expect(html).toMatch(/--brand-primary:\s*#12AB34/);
    expect(html).toMatch(/--brand-accent:\s*#654321/);
    expect(html).not.toMatch(/[^-]primaryColor/);
  });
});

describe('renderDocumentHtml: the footer phone numbers', () => {
  const footerView = (): DocumentView => {
    const view = hostileView('x', 'SIMPLE');
    view.seller = {
      legalName: 'Vista Financials Accounting and Taxation FZC',
      addressLines: [
        '2001 - 2007, 20th Floor, The Exchange Tower',
        'Business Bay, Dubai',
        'P.O. Box 71706',
      ],
      trn: null,
      phone: '+97147700786',
      additionalPhones: ['+971581064261'],
      email: 'tax@TheVistaCorp.com',
      website: 'www.TheVistaCorp.com',
    };
    view.sections = [section('COVER'), section('PRICING')];
    return view;
  };

  it('prints "+971 4 770 0786" and "+971 58 106 4261"', () => {
    const html = renderDocumentHtml(footerView());
    expect(html).toContain('+971 4 770 0786');
    expect(html).toContain('+971 58 106 4261');
    expect(html).toContain('tax@TheVistaCorp.com');
    expect(html).toContain('www.TheVistaCorp.com');
    expect(html).toContain(
      '2001 - 2007, 20th Floor, The Exchange Tower<br>Business Bay, Dubai<br>P.O. Box 71706',
    );
  });

  it('prints the landline before the other numbers', () => {
    const html = renderDocumentHtml(footerView());
    expect(html.indexOf('+971 4 770 0786')).toBeLessThan(
      html.indexOf('+971 58 106 4261'),
    );
  });
});

describe('internationalPhone', () => {
  it.each([
    ['+97147700786', '+971 4 770 0786'],
    ['+971581064261', '+971 58 106 4261'],
    ['+971501234567', '+971 50 123 4567'],
    ['+442071838750', '+44 20 7183 8750'],
  ])('%s prints as %s', (e164, printed) => {
    expect(internationalPhone(e164)).toBe(printed);
  });

  it('returns what it cannot parse, as typed', () => {
    expect(internationalPhone('not a number')).toBe('not a number');
    expect(internationalPhone('')).toBe('');
  });

  // libphonenumber's own metadata, not our code: a UAE landline's local part
  // cannot start with 1, so "+971 4 1234567" has no format to apply and is
  // printed unspaced. Real numbers (above) format normally.
  it('prints the invalid sample number +97141234567 unspaced', () => {
    expect(internationalPhone('+97141234567')).toBe('+971 41234567');
  });
});
