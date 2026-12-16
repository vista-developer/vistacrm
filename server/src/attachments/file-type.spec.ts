import { cleanFileName, contentDisposition, detectFileType } from './file-type';

function zip(...entries: { name: string; flags?: number }[]): Buffer {
  const local = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const headers = entries.map(({ name, flags }) => {
    const bytes = Buffer.from(name);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    header.writeUInt16LE(flags ?? 0, 8);
    header.writeUInt16LE(bytes.length, 28);
    return Buffer.concat([header, bytes]);
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, ...headers, end]);
}

function ole(name: string): Buffer {
  return Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.from(name, 'utf16le'),
  ]);
}

describe('attachment type and names', () => {
  it.each([
    ['a.pdf', Buffer.from('%PDF-1.7'), 'application/pdf'],
    ['a.jpg', Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg'],
    ['a.jpeg', Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg'],
    [
      'a.png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      'image/png',
    ],
    ['a.webp', Buffer.from('RIFF....WEBP'), 'image/webp'],
    ['a.doc', ole('WordDocument'), 'application/msword'],
    ['a.xls', ole('Workbook'), 'application/vnd.ms-excel'],
    [
      'a.docx',
      zip({ name: 'word/document.xml' }),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    [
      'a.xlsx',
      zip({ name: 'xl/workbook.xml' }),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    ['a.csv', Buffer.from('name,amount\r\nليلى,3\n'), 'text/csv'],
  ])('checks the actual content of %s', (name, data, contentType) => {
    expect(detectFileType(name, data)?.contentType).toBe(contentType);
    expect(detectFileType(name, Buffer.from([0, 1, 2, 3]))).toBeNull();
  });

  it('rejects the wrong Office type, macros, encrypted ZIP and SVG', () => {
    expect(
      detectFileType('file.xlsx', zip({ name: 'word/document.xml' })),
    ).toBeNull();
    expect(
      detectFileType(
        'file.docx',
        zip({ name: 'word/document.xml' }, { name: 'word/vbaProject.bin' }),
      ),
    ).toBeNull();
    expect(
      detectFileType('file.docx', zip({ name: 'word/document.xml', flags: 1 })),
    ).toBeNull();
    expect(detectFileType('file.pdf', Buffer.from('<svg/>'))).toBeNull();
  });

  it('cleans names and generates safe ASCII and UTF-8 disposition names', () => {
    expect(cleanFileName('../folder/  ملف\u202e   ضريبة.pdf', 'pdf')).toBe(
      'ملف ضريبة.pdf',
    );
    expect(cleanFileName('.pdf', 'pdf')).toBe('file.pdf');
    expect(cleanFileName('x'.repeat(170) + '.pdf', 'pdf')).toMatch(
      /^x{146}\.pdf$/,
    );
    expect(contentDisposition('ضريبة.pdf', true)).toBe(
      'inline; filename="_____.pdf"; filename*=UTF-8\'\'%D8%B6%D8%B1%D9%8A%D8%A8%D8%A9.pdf',
    );
    expect(contentDisposition('a"\r\n.pdf', false)).toBe(
      'attachment; filename="a___.pdf"; filename*=UTF-8\'\'a%22%0D%0A.pdf',
    );
  });
});
