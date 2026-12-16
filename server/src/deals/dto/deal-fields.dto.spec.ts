import { createValidationPipe } from '../../common/validation.pipe';
import {
  CreateDealDto,
  DealFieldsDto,
  MoveDealStageDto,
  UpdateDealDto,
} from './deal-fields.dto';

const account = '6f1d4c3e-8a52-4d0e-9b7a-2c5e1f3a9b10';

function validate(metatype: new () => object, body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype });
}

describe('deal fields', () => {
  const withAmount = (amount: unknown): Promise<unknown> =>
    validate(DealFieldsDto, { title: 'Deal', amount });

  it.each(['0', '12500', '12500.5', '12500.50', '999999999999'])(
    'accepts the amount %s',
    async (amount) => {
      await expect(withAmount(amount)).resolves.toMatchObject({ amount });
    },
  );

  it.each(['-1', '1,000', '1.234', '1000000000000', 'abc', '.5', '5.'])(
    'refuses the amount %s',
    async (amount) => {
      await expect(withAmount(amount)).rejects.toThrow(
        'Enter an amount like 12500 or 12500.50',
      );
    },
  );

  it('turns an empty amount into null and refuses a number', async () => {
    await expect(withAmount('  ')).resolves.toMatchObject({ amount: null });
    await expect(withAmount(1000)).rejects.toThrow();
  });

  it('accepts real dates and refuses impossible or malformed ones', async () => {
    const withDate = (expectedCloseDate: unknown): Promise<unknown> =>
      validate(DealFieldsDto, { title: 'Deal', expectedCloseDate });
    await expect(withDate('2027-02-28')).resolves.toMatchObject({
      expectedCloseDate: '2027-02-28',
    });
    await expect(withDate('2020-01-01')).resolves.toBeDefined();
    await expect(withDate('')).resolves.toMatchObject({
      expectedCloseDate: null,
    });
    await expect(withDate('2027-02-30')).rejects.toThrow('Enter a valid date');
    await expect(withDate('2027-2-3')).rejects.toThrow('Enter a valid date');
    await expect(withDate('2027-02-28T10:00:00Z')).rejects.toThrow(
      'Enter a valid date',
    );
  });

  it('collapses spaces in the title and refuses a blank one', async () => {
    await expect(
      validate(DealFieldsDto, { title: '  Annual   audit ' }),
    ).resolves.toMatchObject({ title: 'Annual audit' });
    await expect(validate(DealFieldsDto, { title: '   ' })).rejects.toThrow();
  });

  it('accepts supported currencies and periods, and refuses null, KWD and unknown values', async () => {
    await expect(
      validate(DealFieldsDto, {
        title: 'Deal',
        currency: 'USD',
        billingInterval: 'QUARTERLY',
      }),
    ).resolves.toBeDefined();
    for (const currency of ['KWD', 'usd', 'XAU', null, 12]) {
      await expect(
        validate(DealFieldsDto, { title: 'Deal', currency }),
      ).rejects.toThrow('Choose one of the active currencies');
    }
    for (const billingInterval of ['WEEKLY', null]) {
      await expect(
        validate(DealFieldsDto, { title: 'Deal', billingInterval }),
      ).rejects.toThrow();
    }
  });
});

describe('deal create and update bodies', () => {
  it('needs a company on create and takes no stage', async () => {
    await expect(validate(CreateDealDto, { title: 'Deal' })).rejects.toThrow(
      'accountId',
    );
    await expect(
      validate(CreateDealDto, { title: 'Deal', accountId: account }),
    ).resolves.toBeDefined();
    await expect(
      validate(CreateDealDto, {
        title: 'Deal',
        accountId: account,
        stageId: account,
      }),
    ).rejects.toThrow('property stageId should not exist');
  });

  it('refuses a stage, an owner and null for required fields on update', async () => {
    await expect(validate(UpdateDealDto, { stageId: account })).rejects.toThrow(
      'property stageId should not exist',
    );
    await expect(validate(UpdateDealDto, { ownerId: account })).rejects.toThrow(
      'property ownerId should not exist',
    );
    for (const body of [
      { title: null },
      { accountId: null },
      { tagIds: null },
    ]) {
      await expect(validate(UpdateDealDto, body)).rejects.toThrow();
    }
    await expect(
      validate(UpdateDealDto, {
        amount: null,
        expectedCloseDate: null,
        primaryContactId: null,
      }),
    ).resolves.toMatchObject({
      amount: null,
      expectedCloseDate: null,
      primaryContactId: null,
    });
  });

  it('validates the stage move body', async () => {
    await expect(
      validate(MoveDealStageDto, { stageId: account, lostReason: 'OTHER' }),
    ).resolves.toBeDefined();
    await expect(
      validate(MoveDealStageDto, { stageId: account, lostReason: null }),
    ).rejects.toThrow();
    await expect(
      validate(MoveDealStageDto, { stageId: account, lostReason: 'NOPE' }),
    ).rejects.toThrow();
    await expect(
      validate(MoveDealStageDto, {
        stageId: account,
        lostNote: 'x'.repeat(501),
      }),
    ).rejects.toThrow();
    await expect(validate(MoveDealStageDto, {})).rejects.toThrow();
  });
});
