import {
  cleanFileName,
  contentDisposition,
  detectFileType,
  extensionOfKey,
  fileKindOf,
  fileKindOfName,
  renamedFileName,
} from './file-type';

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

describe('macros in old and new Office files (plan 16, 5.2)', () => {
  it('refuses old Word and Excel files with a VBA stream, accepts them without', () => {
    expect(detectFileType('a.doc', ole('WordDocument'))).not.toBeNull();
    expect(
      detectFileType(
        'a.doc',
        Buffer.concat([ole('WordDocument'), ole('_VBA_PROJECT')]),
      ),
    ).toBeNull();
    expect(detectFileType('a.xls', ole('Workbook'))).not.toBeNull();
    expect(
      detectFileType(
        'a.xls',
        Buffer.concat([ole('Workbook'), ole('_VBA_PROJECT_CUR')]),
      ),
    ).toBeNull();
  });

  it('refuses an xlsx with macro sheets, accepts one with plain sheets', () => {
    expect(
      detectFileType(
        'a.xlsx',
        zip({ name: 'xl/workbook.xml' }, { name: 'xl/worksheets/sheet1.xml' }),
      ),
    ).not.toBeNull();
    expect(
      detectFileType(
        'a.xlsx',
        zip({ name: 'xl/workbook.xml' }, { name: 'xl/macrosheets/sheet1.xml' }),
      ),
    ).toBeNull();
  });
});

describe('file kinds', () => {
  it('maps a content type to a kind, nothing else', () => {
    expect(fileKindOf('application/pdf')).toBe('PDF');
    expect(fileKindOf('image/webp')).toBe('IMAGE');
    expect(fileKindOf('application/msword')).toBe('WORD');
    expect(fileKindOf('application/vnd.ms-excel')).toBe('EXCEL');
    expect(fileKindOf('text/csv')).toBe('CSV');
    expect(fileKindOf('text/html')).toBeNull();
  });

  it('maps the extension of an old stored name to a kind', () => {
    expect(fileKindOfName('Passport Ahmed.PDF')).toBe('PDF');
    expect(fileKindOfName('photo.jpeg')).toBe('IMAGE');
    expect(fileKindOfName('sheet.xlsx')).toBe('EXCEL');
    expect(fileKindOfName('noext')).toBeNull();
  });
});

describe('renamedFileName', () => {
  it('keeps the stored extension whether it is typed, typed in another case, or left out', () => {
    expect(renamedFileName('Passport', 'pdf')).toBe('Passport.pdf');
    expect(renamedFileName('Passport.pdf', 'pdf')).toBe('Passport.pdf');
    expect(renamedFileName('Passport.PDF', 'pdf')).toBe('Passport.pdf');
  });

  it('does not change the type when another extension is typed', () => {
    expect(renamedFileName('report.xlsx', 'pdf')).toBe('report.xlsx.pdf');
    expect(renamedFileName('x.exe', 'png')).toBe('x.exe.png');
  });

  it('cleans the name and refuses what is empty after cleaning', () => {
    expect(renamedFileName('../a/  ملف\u202e   ضريبة', 'pdf')).toBe(
      'ملف ضريبة.pdf',
    );
    expect(renamedFileName('   ', 'pdf')).toBeNull();
    expect(renamedFileName('.pdf', 'pdf')).toBeNull();
    expect(renamedFileName('...', 'pdf')).toBeNull();
    expect(renamedFileName('\u202e\u200f', 'pdf')).toBeNull();
  });

  it('cuts a long name to the limit, keeping the extension', () => {
    const name = renamedFileName('x'.repeat(300), 'pdf') ?? '';
    expect(name).toMatch(/^x{146}\.pdf$/);
    expect(Array.from(name)).toHaveLength(150);
  });

  it('reads the extension of a storage key', () => {
    expect(extensionOfKey('attachments/c/deals/d/0a1b.PDF')).toBe('pdf');
  });
});
