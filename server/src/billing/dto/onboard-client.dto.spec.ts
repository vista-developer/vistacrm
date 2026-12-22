import { createValidationPipe } from '../../common/validation.pipe';
import { OnboardClientDto } from './onboard-client.dto';
import { UpdateEngagementDto } from './update-engagement.dto';

const contact = '6f1d4c3e-8a52-4d0e-9b7a-2c5e1f3a9b10';
const service = '7f1d4c3e-8a52-4d0e-9b7a-2c5e1f3a9b11';
const other = '8f1d4c3e-8a52-4d0e-9b7a-2c5e1f3a9b12';

function validate(metatype: new () => object, body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype });
}

const ok = {
  startDate: '2027-01-01',
  billingContactIds: [contact],
  services: [{ serviceId: service, frequency: 'MONTHLY' }],
};

describe('OnboardClientDto', () => {
  it('accepts a valid body, an empty service list and a null assignee', async () => {
    await expect(validate(OnboardClientDto, ok)).resolves.toBeDefined();
    await expect(
      validate(OnboardClientDto, { ...ok, services: [] }),
    ).resolves.toBeDefined();
    await expect(
      validate(OnboardClientDto, {
        ...ok,
        endDate: null,
        services: [
          { serviceId: service, frequency: 'YEARLY', assigneeId: null },
        ],
      }),
    ).resolves.toBeDefined();
  });

  it('refuses impossible and malformed dates', async () => {
    await expect(
      validate(OnboardClientDto, { ...ok, startDate: '2027-02-30' }),
    ).rejects.toThrow('Enter a valid date');
    await expect(
      validate(OnboardClientDto, { ...ok, startDate: '1/2/2027' }),
    ).rejects.toThrow('Enter a valid date');
    await expect(
      validate(OnboardClientDto, { ...ok, endDate: '2027-13-01' }),
    ).rejects.toThrow('Enter a valid date');
  });

  it('refuses an empty or duplicate contact list', async () => {
    await expect(
      validate(OnboardClientDto, { ...ok, billingContactIds: [] }),
    ).rejects.toThrow('Choose who gets the bills');
    await expect(
      validate(OnboardClientDto, {
        ...ok,
        billingContactIds: [contact, contact],
      }),
    ).rejects.toThrow();
  });

  it('refuses the same service twice', async () => {
    await expect(
      validate(OnboardClientDto, {
        ...ok,
        services: [
          { serviceId: service, frequency: 'MONTHLY' },
          { serviceId: service, frequency: 'YEARLY' },
        ],
      }),
    ).rejects.toThrow('Each service once');
    await expect(
      validate(OnboardClientDto, {
        ...ok,
        services: [
          { serviceId: service, frequency: 'MONTHLY' },
          { serviceId: other, frequency: 'YEARLY' },
        ],
      }),
    ).resolves.toBeDefined();
  });

  it('refuses any field about money', async () => {
    for (const extra of [
      { amount: '100.00' },
      { vatRate: '5' },
      { currency: 'USD' },
      { billingInterval: 'MONTHLY' },
    ]) {
      await expect(
        validate(OnboardClientDto, { ...ok, ...extra }),
      ).rejects.toThrow();
    }
  });
});

describe('UpdateEngagementDto', () => {
  it('takes every field as optional', async () => {
    await expect(validate(UpdateEngagementDto, {})).resolves.toBeDefined();
    await expect(
      validate(UpdateEngagementDto, { endDate: null }),
    ).resolves.toBeDefined();
  });

  it('applies the same rules when a field is given', async () => {
    await expect(
      validate(UpdateEngagementDto, { startDate: '2027-02-30' }),
    ).rejects.toThrow('Enter a valid date');
    await expect(
      validate(UpdateEngagementDto, { billingContactIds: [] }),
    ).rejects.toThrow('Choose who gets the bills');
    await expect(
      validate(UpdateEngagementDto, { amount: '1' }),
    ).rejects.toThrow();
  });
});
