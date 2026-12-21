/* eslint-disable @typescript-eslint/no-unused-vars */
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ApplyQuotationTemplateDto,
  CreateQuotationDto,
  DecideQuotationDto,
  PreviewQuotationTotalsDto,
  QuotationLineDto,
  SendQuotationDto,
  UpdateQuotationDto,
} from './quotation-fields.dto';
import { ListQuotationsDto } from './list-quotations.dto';
import { AcceptQuotationDto } from '../online/dto/accept-quotation.dto';
import { CompanySettingsDto } from '../../settings/dto/company-settings.dto';
import { QuotationSettingsDto } from '../../settings/dto/quotation-settings.dto';

type Cls<T> = new () => T;

/** Flattens nested errors to "path" -> messages. */
async function errorsOf<T extends object>(
  cls: Cls<T>,
  body: Record<string, unknown>,
): Promise<Record<string, string[]>> {
  const errors = await validate(plainToInstance(cls, body));
  const out: Record<string, string[]> = {};
  const walk = (list: typeof errors, prefix: string): void => {
    for (const e of list) {
      const path = prefix === '' ? e.property : `${prefix}.${e.property}`;
      if (e.constraints) out[path] = Object.values(e.constraints);
      if (e.children?.length) walk(e.children, path);
    }
  };
  walk(errors, '');
  return out;
}

const ID = '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60';
const line = {
  quantity: '1',
  unitPrice: '500',
  vatMode: 'ADDED',
};

describe('QuotationLineDto', () => {
  it('accepts a custom line and a catalog line', async () => {
    expect(
      await errorsOf(QuotationLineDto, { ...line, name: 'Setup' }),
    ).toEqual({});
    expect(
      await errorsOf(QuotationLineDto, {
        ...line,
        serviceId: ID,
        discount: '10.50',
      }),
    ).toEqual({});
  });

  it.each(['abc', '1.234', '123456789', '-1', '', '1,5', ' 1'])(
    'refuses the quantity %p with the plan message',
    async (quantity) => {
      const errors = await errorsOf(QuotationLineDto, { ...line, quantity });
      expect(errors.quantity).toBeDefined();
    },
  );

  it('uses the plan message for a bad quantity', async () => {
    const errors = await errorsOf(QuotationLineDto, { ...line, quantity: 'x' });
    expect(errors.quantity).toContain('Enter a quantity like 1 or 2.5');
  });

  it.each(['2.5', '1', '12345678', '0.5', '10.25'])(
    'accepts the quantity %p',
    async (quantity) => {
      expect(
        (await errorsOf(QuotationLineDto, { ...line, quantity })).quantity,
      ).toBeUndefined();
    },
  );

  it.each(['12.345', '-5', 'abc', '1e3', '', '12,50'])(
    'refuses the amount %p on price and discount',
    async (bad) => {
      const errors = await errorsOf(QuotationLineDto, {
        ...line,
        unitPrice: bad,
        discount: bad,
      });
      expect(errors.unitPrice).toBeDefined();
      expect(errors.discount).toBeDefined();
    },
  );

  it('refuses a number where a decimal string is needed', async () => {
    const errors = await errorsOf(QuotationLineDto, {
      ...line,
      unitPrice: 500,
      quantity: 1,
    });
    expect(errors.unitPrice).toBeDefined();
    expect(errors.quantity).toBeDefined();
  });

  it('refuses an unknown VAT option and a missing one', async () => {
    expect(
      (await errorsOf(QuotationLineDto, { ...line, vatMode: 'NONE' })).vatMode,
    ).toBeDefined();
    const { vatMode: _v, ...noMode } = line;
    expect((await errorsOf(QuotationLineDto, noMode)).vatMode).toBeDefined();
  });

  it('refuses ids that are not v4 UUIDs and lower-cases valid ones', async () => {
    const errors = await errorsOf(QuotationLineDto, {
      ...line,
      id: 'nope',
      serviceId: 'nope',
      packageId: 'nope',
    });
    expect(errors.id).toBeDefined();
    expect(errors.serviceId).toBeDefined();
    expect(errors.packageId).toBeDefined();
    const dto = plainToInstance(QuotationLineDto, {
      ...line,
      serviceId: ID.toUpperCase(),
    });
    expect(dto.serviceId).toBe(ID);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('collapses spaces in a name and refuses an empty or over-long one', async () => {
    expect(
      plainToInstance(QuotationLineDto, { ...line, name: '  Back   log ' })
        .name,
    ).toBe('Back log');
    expect(
      (await errorsOf(QuotationLineDto, { ...line, name: '   ' })).name,
    ).toBeDefined();
    expect(
      (await errorsOf(QuotationLineDto, { ...line, name: 'x'.repeat(201) }))
        .name,
    ).toBeDefined();
  });

  it('keeps line breaks in a description and refuses one over 1000', async () => {
    const dto = plainToInstance(QuotationLineDto, {
      ...line,
      name: 'A',
      description: ' one  \n two ',
    });
    expect(dto.description).toBe('one\ntwo');
    expect(
      (
        await errorsOf(QuotationLineDto, {
          ...line,
          name: 'A',
          description: 'x'.repeat(1001),
        })
      ).description,
    ).toBeDefined();
  });

  it.each(['0', '0.00'])(
    'refuses the zero quantity %p (plan 4.2: quantity must be above 0)',
    async (quantity) => {
      const errors = await errorsOf(QuotationLineDto, { ...line, quantity });
      expect(errors.quantity).toBeDefined();
    },
  );

  it('refuses a total, net or VAT field (the client never sends them)', async () => {
    const dto = plainToInstance(QuotationLineDto, {
      ...line,
      name: 'A',
      total: '1',
      netAmount: '1',
      vatAmount: '1',
    });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.map((e) => e.property).sort()).toEqual([
      'netAmount',
      'total',
      'vatAmount',
    ]);
  });
});

describe('UpdateQuotationDto', () => {
  it('accepts an empty body (the service refuses "nothing to change")', async () => {
    expect(await errorsOf(UpdateQuotationDto, {})).toEqual({});
  });

  it('accepts a full valid body', async () => {
    expect(
      await errorsOf(UpdateQuotationDto, {
        currency: 'AED',
        billingInterval: 'MONTHLY',
        validUntil: '2027-01-31',
        attentionName: 'Sara',
        serviceTitle: 'Accounting',
        contractPeriod: '12 months',
        intro: [{ type: 'paragraph', text: 'Hello' }],
        scope: [],
        terms: [{ type: 'paragraph', text: 'Net 14' }],
        items: [{ ...line, name: 'A' }],
      }),
    ).toEqual({});
  });

  it('refuses an unknown currency with the plan message', async () => {
    const errors = await errorsOf(UpdateQuotationDto, { currency: 'XYZ' });
    expect(errors.currency).toContain('Choose one of the active currencies');
  });

  it('refuses a null currency and an unknown billing interval', async () => {
    const errors = await errorsOf(UpdateQuotationDto, {
      currency: null,
      billingInterval: 'WEEKLY',
    });
    expect(errors.currency).toBeDefined();
    expect(errors.billingInterval).toBeDefined();
  });

  it.each([
    '2027-02-30',
    '31/01/2027',
    '2027-1-1',
    '2027-01-31T00:00:00Z',
    'tomorrow',
  ])('refuses the date %p', async (validUntil) => {
    const errors = await errorsOf(UpdateQuotationDto, { validUntil });
    expect(errors.validUntil).toContain('Enter a valid date');
  });

  it('lets attention, service title and contract period be cleared with null or blank', async () => {
    const dto = plainToInstance(UpdateQuotationDto, {
      attentionName: '  ',
      serviceTitle: '   ',
      contractPeriod: '',
    });
    expect(dto.attentionName).toBeNull();
    expect(dto.serviceTitle).toBeNull();
    expect(dto.contractPeriod).toBeNull();
    expect(await validate(dto)).toHaveLength(0);
  });

  it('refuses over-long attention, service title and contract period', async () => {
    const errors = await errorsOf(UpdateQuotationDto, {
      attentionName: 'x'.repeat(121),
      serviceTitle: 'x'.repeat(201),
      contractPeriod: 'x'.repeat(201),
    });
    expect(errors.attentionName).toBeDefined();
    expect(errors.serviceTitle).toBeDefined();
    expect(errors.contractPeriod).toBeDefined();
  });

  it.each(['intro', 'scope', 'terms'])(
    'takes %s as an array of at most 60 blocks (the service checks each block)',
    async (key) => {
      expect(await errorsOf(UpdateQuotationDto, { [key]: [] })).toEqual({});
      const sixty = Array.from({ length: 60 }, () => ({ type: 'pageBreak' }));
      expect(await errorsOf(UpdateQuotationDto, { [key]: sixty })).toEqual({});
      const many = Array.from({ length: 61 }, () => ({ type: 'pageBreak' }));
      expect(
        (await errorsOf(UpdateQuotationDto, { [key]: many }))[key],
      ).toBeDefined();
      expect(
        (await errorsOf(UpdateQuotationDto, { [key]: 'text' }))[key],
      ).toBeDefined();
    },
  );

  it('refuses an empty item list and more than 50 lines', async () => {
    expect(
      (await errorsOf(UpdateQuotationDto, { items: [] })).items,
    ).toBeDefined();
    const many = Array.from({ length: 51 }, () => ({ ...line, name: 'A' }));
    expect(
      (await errorsOf(UpdateQuotationDto, { items: many })).items,
    ).toBeDefined();
    const fifty = Array.from({ length: 50 }, () => ({ ...line, name: 'A' }));
    expect(await errorsOf(UpdateQuotationDto, { items: fifty })).toEqual({});
  });

  it('reports a bad line with its position', async () => {
    const errors = await errorsOf(UpdateQuotationDto, {
      items: [
        { ...line, name: 'A' },
        { ...line, name: 'B', quantity: 'x' },
      ],
    });
    expect(errors['items.1.quantity']).toBeDefined();
    expect(errors['items.0.quantity']).toBeUndefined();
  });
});

describe('PreviewQuotationTotalsDto', () => {
  it('accepts lines of the money fields only', async () => {
    expect(
      await errorsOf(PreviewQuotationTotalsDto, {
        currency: 'AED',
        lines: [line, { ...line, discount: '5' }],
      }),
    ).toEqual({});
  });

  it('refuses no lines, a missing currency and a bad amount', async () => {
    expect(
      (
        await errorsOf(PreviewQuotationTotalsDto, {
          currency: 'AED',
          lines: [],
        })
      ).lines,
    ).toBeDefined();
    expect(
      (await errorsOf(PreviewQuotationTotalsDto, { lines: [line] })).currency,
    ).toBeDefined();
    const errors = await errorsOf(PreviewQuotationTotalsDto, {
      currency: 'AED',
      lines: [{ ...line, unitPrice: '1.999' }],
    });
    expect(errors['lines.0.unitPrice']).toBeDefined();
  });

  it('refuses 51 lines', async () => {
    const lines = Array.from({ length: 51 }, () => line);
    expect(
      (await errorsOf(PreviewQuotationTotalsDto, { currency: 'AED', lines }))
        .lines,
    ).toBeDefined();
  });
});

describe('SendQuotationDto', () => {
  const ok = {
    contactIds: [ID],
    subject: 'Quotation QT-2026-0001',
    message: 'Please find it attached',
  };

  it('accepts a valid body, lower-cases ids and collapses the subject', async () => {
    expect(await errorsOf(SendQuotationDto, { ...ok, copyMe: true })).toEqual(
      {},
    );
    const dto = plainToInstance(SendQuotationDto, {
      ...ok,
      contactIds: [ID.toUpperCase()],
      subject: '  A   B ',
    });
    expect(dto.contactIds).toEqual([ID]);
    expect(dto.subject).toBe('A B');
  });

  it('refuses no recipients, more than 5, duplicates and non-UUIDs', async () => {
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, contactIds: [] })).contactIds,
    ).toBeDefined();
    const ids = [
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f61',
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f62',
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f63',
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f64',
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f65',
      '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f66',
    ];
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, contactIds: ids })).contactIds,
    ).toBeDefined();
    expect(
      await errorsOf(SendQuotationDto, { ...ok, contactIds: ids.slice(0, 5) }),
    ).toEqual({});
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, contactIds: [ID, ID] }))
        .contactIds,
    ).toBeDefined();
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, contactIds: ['x'] }))
        .contactIds,
    ).toBeDefined();
  });

  it('refuses a free-typed address in place of a contact id', async () => {
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, contactIds: ['a@b.test'] }))
        .contactIds,
    ).toBeDefined();
  });

  it('refuses an empty or over-long subject and message', async () => {
    const errors = await errorsOf(SendQuotationDto, {
      ...ok,
      subject: '  ',
      message: '',
    });
    expect(errors.subject).toBeDefined();
    expect(errors.message).toBeDefined();
    const long = await errorsOf(SendQuotationDto, {
      ...ok,
      subject: 'x'.repeat(201),
      message: 'x'.repeat(5001),
    });
    expect(long.subject).toBeDefined();
    expect(long.message).toBeDefined();
  });

  it('refuses copyMe that is not a boolean', async () => {
    expect(
      (await errorsOf(SendQuotationDto, { ...ok, copyMe: 'yes' })).copyMe,
    ).toBeDefined();
  });
});

describe('DecideQuotationDto', () => {
  it('accepts ACCEPTED and REJECTED, with or without a note', async () => {
    expect(await errorsOf(DecideQuotationDto, { status: 'ACCEPTED' })).toEqual(
      {},
    );
    expect(
      await errorsOf(DecideQuotationDto, {
        status: 'REJECTED',
        note: 'Too dear',
      }),
    ).toEqual({});
  });

  it.each(['SENT', 'DRAFT', 'EXPIRED', 'SUPERSEDED', 'accepted', ''])(
    'refuses the status %p',
    async (status) => {
      expect(
        (await errorsOf(DecideQuotationDto, { status })).status,
      ).toBeDefined();
    },
  );

  it('turns a blank note into null and refuses one over 1000', async () => {
    expect(
      plainToInstance(DecideQuotationDto, { status: 'REJECTED', note: '  ' })
        .note,
    ).toBeNull();
    expect(
      (
        await errorsOf(DecideQuotationDto, {
          status: 'REJECTED',
          note: 'x'.repeat(1001),
        })
      ).note,
    ).toBeDefined();
  });
});

describe('ListQuotationsDto', () => {
  it('has the documented defaults', () => {
    const dto = plainToInstance(ListQuotationsDto, {});
    expect(dto).toMatchObject({
      page: 1,
      limit: 25,
      versions: 'LATEST',
      sort: '-createdAt',
    });
  });

  it('turns comma lists into arrays and coerces numbers from the query string', async () => {
    const dto = plainToInstance(ListQuotationsDto, {
      statuses: 'SENT,DRAFT',
      ownerIds: ID.toUpperCase(),
      limit: '100',
      page: '2',
      expiringWithinDays: '7',
    });
    expect(dto.statuses).toEqual(['SENT', 'DRAFT']);
    expect(dto.ownerIds).toEqual([ID]);
    expect(dto.limit).toBe(100);
    expect(dto.expiringWithinDays).toBe(7);
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each([
    ['limit', '101'],
    ['limit', '0'],
    ['page', '0'],
    ['expiringWithinDays', '91'],
    ['expiringWithinDays', '-1'],
    ['statuses', 'SENT,NOPE'],
    ['ownerIds', 'not-a-uuid'],
    ['versions', 'NEWEST'],
    ['sort', 'total'],
    ['sort', '-total'],
    ['search', 'x'.repeat(101)],
  ])('refuses %s=%p', async (key, value) => {
    const errors = await errorsOf(ListQuotationsDto, { [key]: value });
    expect(errors[key]).toBeDefined();
  });

  it('allows every plan sort', async () => {
    for (const sort of [
      'number',
      '-number',
      'createdAt',
      '-createdAt',
      'validUntil',
      '-validUntil',
      'sentAt',
      '-sentAt',
    ]) {
      expect(await errorsOf(ListQuotationsDto, { sort })).toEqual({});
    }
  });
});

describe('CreateQuotationDto and ApplyQuotationTemplateDto', () => {
  it('lets create leave the template out, and lower-cases an id', async () => {
    expect(await errorsOf(CreateQuotationDto, {})).toEqual({});
    const dto = plainToInstance(CreateQuotationDto, {
      templateId: ID.toUpperCase(),
    });
    expect(dto.templateId).toBe(ID);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('refuses a template id that is not a v4 uuid', async () => {
    expect(
      (await errorsOf(CreateQuotationDto, { templateId: 'abc' })).templateId,
    ).toBeDefined();
    expect(
      (await errorsOf(ApplyQuotationTemplateDto, {})).templateId,
    ).toBeDefined();
    expect(
      await errorsOf(ApplyQuotationTemplateDto, { templateId: ID }),
    ).toEqual({});
  });
});

describe('QuotationSettingsDto', () => {
  const ok = {
    prefix: 'qt',
    numberPattern: '{prefix}/{yyyy}/{mm}/{seq}',
    sequenceDigits: 1,
    resetEvery: 'YEAR',
    validityDays: 30,
    emailSubject: 'Subject',
    emailMessage: 'Message',
  };

  it('upper-cases the prefix and the number pattern', async () => {
    const dto = plainToInstance(QuotationSettingsDto, ok);
    expect(dto.prefix).toBe('QT');
    expect(dto.numberPattern).toBe('{PREFIX}/{YYYY}/{MM}/{SEQ}');
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each(['', 'Q-T', 'ABCDEFGHIJK', 'Q T'])(
    'refuses the prefix %p',
    async (prefix) => {
      const errors = await errorsOf(QuotationSettingsDto, { ...ok, prefix });
      expect(errors.prefix).toContain('Use up to 10 letters or digits');
    },
  );

  it.each([0, 366, 1.5, 'abc'])('refuses validity %p', async (validityDays) => {
    expect(
      (await errorsOf(QuotationSettingsDto, { ...ok, validityDays }))
        .validityDays,
    ).toBeDefined();
  });

  it('refuses an empty subject and message, and over-long texts', async () => {
    const errors = await errorsOf(QuotationSettingsDto, {
      ...ok,
      emailSubject: ' ',
      emailMessage: '',
    });
    expect(errors.emailSubject).toBeDefined();
    expect(errors.emailMessage).toBeDefined();
  });

  it('refuses a pattern that breaks a rule, with the rule as the message', async () => {
    const noSeq = await errorsOf(QuotationSettingsDto, {
      ...ok,
      numberPattern: '{prefix}/{yyyy}',
    });
    expect(noSeq.numberPattern).toContain('Use {SEQ} exactly once');
    const noMonth = await errorsOf(QuotationSettingsDto, {
      ...ok,
      numberPattern: '{prefix}-{yyyy}-{seq}',
      resetEvery: 'MONTH',
    });
    expect(noMonth.numberPattern).toContain(
      'Restarting every month needs a year token and {MM}',
    );
  });

  it.each([0, 7, 1.5, 'abc'])(
    'refuses %p minimum digits',
    async (sequenceDigits) => {
      expect(
        (await errorsOf(QuotationSettingsDto, { ...ok, sequenceDigits }))
          .sequenceDigits,
      ).toBeDefined();
    },
  );

  it('refuses an unknown reset period', async () => {
    expect(
      (await errorsOf(QuotationSettingsDto, { ...ok, resetEvery: 'WEEK' }))
        .resetEvery,
    ).toBeDefined();
  });

  it('takes an optional next sequence between 1 and 999999', async () => {
    expect(
      await errorsOf(QuotationSettingsDto, { ...ok, nextSequence: 204 }),
    ).toEqual({});
    for (const nextSequence of [0, 1_000_000, 1.5]) {
      expect(
        (await errorsOf(QuotationSettingsDto, { ...ok, nextSequence }))
          .nextSequence,
      ).toBeDefined();
    }
  });
});

describe('CompanySettingsDto', () => {
  const ok = {
    legalName: 'Vista Accounting',
    addressLines: ['Office 1'],
    vatRate: '5',
  };

  it('accepts the minimum body', async () => {
    expect(await errorsOf(CompanySettingsDto, ok)).toEqual({});
  });

  it('strips spaces and dashes from a TRN and turns blanks into null', async () => {
    const dto = plainToInstance(CompanySettingsDto, {
      ...ok,
      trn: '1001 2345-6700 003',
      phone: ' ',
      email: ' ',
      website: '',
    });
    expect(dto.trn).toBe('100123456700003');
    expect(dto.phone).toBeNull();
    expect(dto.email).toBeNull();
    expect(dto.website).toBeNull();
    expect(await validate(dto)).toHaveLength(0);
  });

  it('takes at most two additional phones as an array of strings', async () => {
    expect(
      await errorsOf(CompanySettingsDto, {
        ...ok,
        additionalPhones: ['+971501234567', '04 123 4567'],
      }),
    ).toEqual({});
    expect(
      (
        await errorsOf(CompanySettingsDto, {
          ...ok,
          additionalPhones: ['1', '2', '3'],
        })
      ).additionalPhones,
    ).toBeDefined();
    expect(
      (await errorsOf(CompanySettingsDto, { ...ok, additionalPhones: 'x' }))
        .additionalPhones,
    ).toBeDefined();
  });

  it('refuses a short TRN with the field message', async () => {
    const errors = await errorsOf(CompanySettingsDto, { ...ok, trn: '12345' });
    expect(errors.trn).toContain('TRN must be 15 digits');
  });

  it('refuses a one character name, five address lines and an empty line', async () => {
    const errors = await errorsOf(CompanySettingsDto, {
      ...ok,
      legalName: 'V',
      addressLines: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(errors.legalName).toBeDefined();
    expect(errors.addressLines).toBeDefined();
    expect(
      (await errorsOf(CompanySettingsDto, { ...ok, addressLines: [' '] }))
        .addressLines,
    ).toBeDefined();
  });

  it('refuses a bad email', async () => {
    const errors = await errorsOf(CompanySettingsDto, { ...ok, email: 'nope' });
    expect(errors.email).toContain('Enter a valid email address');
  });

  it.each(['abc', '1000', '5.555', '-1', '', '5,5'])(
    'refuses the VAT rate %p',
    async (vatRate) => {
      expect(
        (await errorsOf(CompanySettingsDto, { ...ok, vatRate })).vatRate,
      ).toBeDefined();
    },
  );

  it.each(['0', '5', '7.5', '100', '12.25'])(
    'accepts the VAT rate %p shape',
    async (vatRate) => {
      expect(
        (await errorsOf(CompanySettingsDto, { ...ok, vatRate })).vatRate,
      ).toBeUndefined();
    },
  );
});

describe('SendQuotationDto includeLink (plan 19b)', () => {
  const send = {
    contactIds: [ID],
    subject: 'Quotation',
    message: 'Please see attached',
  };

  it('is optional and boolean', async () => {
    expect(await errorsOf(SendQuotationDto, send)).toEqual({});
    expect(
      await errorsOf(SendQuotationDto, { ...send, includeLink: false }),
    ).toEqual({});
    expect(
      (await errorsOf(SendQuotationDto, { ...send, includeLink: 'yes' }))
        .includeLink,
    ).toBeDefined();
  });
});

describe('AcceptQuotationDto (plan 19b, 4.4)', () => {
  const ok = {
    name: 'Sara Khan',
    agree: true,
    strokes: [[10, 10, 60, 40]],
  };

  it('accepts a name, the ticked box and strokes', async () => {
    expect(await errorsOf(AcceptQuotationDto, ok)).toEqual({});
    expect(
      await errorsOf(AcceptQuotationDto, { ...ok, jobTitle: 'Manager' }),
    ).toEqual({});
  });

  it('collapses spaces and drops hidden characters in the name and job title', () => {
    const dto = plainToInstance(AcceptQuotationDto, {
      ...ok,
      name: '  Sara \u202E  Khan\u0000 ',
      jobTitle: '   ',
    });
    expect(dto.name).toBe('Sara Khan');
    expect(dto.jobTitle).toBeNull();
  });

  it('refuses a name under 2 or over 120 characters', async () => {
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, name: 'S' })).name,
    ).toBeDefined();
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, name: 'x'.repeat(121) }))
        .name,
    ).toBeDefined();
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, name: undefined })).name,
    ).toBeDefined();
  });

  it('refuses a job title over 120 characters', async () => {
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, jobTitle: 'x'.repeat(121) }))
        .jobTitle,
    ).toBeDefined();
  });

  it('needs the box ticked, with a plain message', async () => {
    for (const agree of [false, 'true', undefined, 1]) {
      expect(
        (await errorsOf(AcceptQuotationDto, { ...ok, agree })).agree,
      ).toEqual(['Tick the box to accept']);
    }
  });

  it('needs 1 to 60 strokes in a list', async () => {
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, strokes: [] })).strokes,
    ).toBeDefined();
    expect(
      (await errorsOf(AcceptQuotationDto, { ...ok, strokes: 'x' })).strokes,
    ).toBeDefined();
    expect(
      (
        await errorsOf(AcceptQuotationDto, {
          ...ok,
          strokes: Array.from({ length: 61 }, () => [1, 2]),
        })
      ).strokes,
    ).toBeDefined();
  });
});
