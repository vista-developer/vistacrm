import { crc32, deflateSync } from 'node:zlib';
import { PdfService } from './pdf.service';

// fontkit is ES-module only and Jest cannot load it. The built-in fonts used
// here never call it.

import type { SalesDocument, SalesDocumentLine } from './pdf.types';

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A 2 x 2 RGBA PNG with a transparent pixel. */
function png(): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat([row, row]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** pdfkit embeds a JPEG as it is and reads only the frame header. */
function jpeg(): Buffer {
  const frame = Buffer.alloc(19);
  frame[0] = 0xff;
  frame[1] = 0xc0;
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(40, 5);
  frame.writeUInt16BE(80, 7);
  frame[9] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    frame,
    Buffer.from([0xff, 0xd9]),
  ]);
}

function line(n: number): SalesDocumentLine {
  return {
    name: `Service ${n}`,
    description: 'Monthly bookkeeping',
    includes: null,
    quantity: '1.00',
    unitPrice: '500.00',
    vatMode: n % 2 === 0 ? 'INCLUDED' : 'ADDED',
    discount: '0.00',
    net: '500.00',
    vat: '25.00',
    total: '525.00',
  };
}

function document(over: Partial<SalesDocument> = {}): SalesDocument {
  return {
    label: 'QUOTATION',
    number: 'QT-2026-0001',
    version: 1,
    issuedOn: '2026-12-19',
    validUntil: '2027-01-18',
    draft: false,
    currency: 'AED',
    billingInterval: 'MONTHLY',
    seller: {
      legalName: 'Vista Accounting LLC',
      addressLines: ['Office 1', 'Dubai'],
      trn: '100000000000003',
      phone: '+971500000000',
      email: 'hello@example.com',
      website: 'example.com',
    },
    logo: null,
    client: { name: 'Acme Trading LLC', attention: 'Sam Client' },
    lines: [line(1)],
    totals: {
      vatRate: '5.00',
      subtotal: '500.00',
      discountTotal: null,
      vatAmount: '25.00',
      total: '525.00',
    },
    terms: 'Payment within 14 days.',
    ...over,
  };
}

const service = new PdfService();
const render = (doc: SalesDocument): Promise<Buffer> =>
  service.renderSalesDocument(doc, { compress: false });

/** Text pdfkit wrote as hex strings, joined, so a word can be searched. */
function hexText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const pieces = [...raw.matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => m[1] ?? '');
  return pieces
    .map((hex) =>
      (hex.match(/../g) ?? [])
        .map((h) => String.fromCharCode(parseInt(h, 16)))
        .join(''),
    )
    .join('');
}

function pageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
}

describe('PdfService.renderSalesDocument', () => {
  it('returns a PDF', async () => {
    const pdf = await render(document());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(hexText(pdf)).toContain('QT-2026-0001');
  });

  it('marks a draft and only a draft', async () => {
    expect(hexText(await render(document({ draft: true })))).toContain('DRAFT');
    expect(hexText(await render(document({ draft: false })))).not.toContain(
      'DRAFT',
    );
  });

  it('breaks pages and repeats the table header for 50 lines', async () => {
    const lines = Array.from({ length: 50 }, (_, i) => line(i + 1));
    const pdf = await render(document({ lines }));
    expect(pageCount(pdf)).toBeGreaterThan(1);
    const text = hexText(pdf);
    const headers = text.split('Unit price').length - 1;
    expect(headers).toBe(pageCount(pdf));
  });

  it('renders with a logo, without one, and with corrupt logo bytes', async () => {
    const withLogo = await render(document({ logo: png() }));
    const without = await render(document({ logo: null }));
    const corrupt = await render(
      document({ logo: Buffer.from('not an image at all') }),
    );
    for (const pdf of [withLogo, without, corrupt]) {
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    }
    expect(withLogo.length).toBeGreaterThan(without.length);
  });

  it('prints text outside Latin-1 as a question mark', async () => {
    const pdf = await render(
      document({ client: { name: 'مؤسسة Acme', attention: null } }),
    );
    expect(hexText(pdf)).toContain('? Acme');
  });
});

describe('PdfService.checkLogo', () => {
  it('accepts a small PNG with transparency and a JPEG', async () => {
    await expect(service.checkLogo(png())).resolves.toBe(true);
    await expect(service.checkLogo(jpeg())).resolves.toBe(true);
  });

  it('refuses corrupt bytes', async () => {
    await expect(service.checkLogo(Buffer.from('garbage'))).resolves.toBe(
      false,
    );
    const broken = png();
    broken.fill(0x41, 40);
    await expect(service.checkLogo(broken)).resolves.toBe(false);
  });
});
