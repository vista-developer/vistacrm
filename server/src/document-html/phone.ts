import { PhoneNumberFormat, PhoneNumberUtil } from 'google-libphonenumber';

const util = PhoneNumberUtil.getInstance();

/** "+97147700786" as "+971 4 770 0786"; anything that does not parse is returned as it came. */
export function internationalPhone(e164: string): string {
  try {
    return util.format(util.parse(e164), PhoneNumberFormat.INTERNATIONAL);
  } catch {
    return e164;
  }
}
