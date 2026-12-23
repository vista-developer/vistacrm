import { parsePeriodProformaSettings } from './period-proforma-settings';

describe('parsePeriodProformaSettings', () => {
  it('accepts a full valid value', () => {
    expect(
      parsePeriodProformaSettings({
        auto: true,
        daysBefore: 7,
        sendTime: '09:30',
      }),
    ).toEqual({ auto: true, daysBefore: 7, sendTime: '09:30' });
  });

  it.each([
    null,
    'x',
    [],
    {},
    { auto: 'yes', daysBefore: 7, sendTime: '09:30' },
    { auto: true, daysBefore: 31, sendTime: '09:30' },
    { auto: true, daysBefore: -1, sendTime: '09:30' },
    { auto: true, daysBefore: 1.5, sendTime: '09:30' },
    { auto: true, daysBefore: 7, sendTime: '9:30' },
    { auto: true, daysBefore: 7, sendTime: '24:00' },
  ])('returns null for %j so the defaults apply', (value) => {
    expect(parsePeriodProformaSettings(value)).toBeNull();
  });
});
