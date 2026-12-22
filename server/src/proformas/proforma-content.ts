/**
 * What a proforma freezes when it is first sent (plan 20, 5.6): the brand
 * theme, the seller, the client's details, the bank block and the issue day,
 * so the document never changes after the send. Pure. Own file, own reader:
 * the quotation reader rejects unknown keys and must never see these.
 */
import { PROFORMA_CONTENT_MAX_BYTES } from '../common/constants';
import { HEX_COLOR, type PricingStyle } from '../document-html/content';
import type { DocumentSeller } from '../document-html/types';

export type ProformaContent = {
  schema: 1;
  theme: {
    primaryColor: string;
    accentColor: string;
    pricingStyle: PricingStyle;
  };
  seller: DocumentSeller;
  client: {
    name: string;
    addressLines: string[];
    city: string | null;
    country: string | null;
    trn: string | null;
  };
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    accountNumber: string | null;
    branch: string | null;
    swift: string | null;
  } | null;
  /** YYYY-MM-DD, company calendar. */
  issuedOn: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => key in value);
}

function textOrNull(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' && value.length <= max ? value : undefined;
}

function stringList(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: string[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== 'string' || entry.length > 400) return null;
    out.push(entry);
  }
  return out;
}

/** The stored JSON as content; null for anything that is not exactly the shape written. */
export function readProformaContent(value: unknown): ProformaContent | null {
  if (!isRecord(value)) return null;
  if (JSON.stringify(value).length > PROFORMA_CONTENT_MAX_BYTES) return null;
  if (
    !exactKeys(value, [
      'schema',
      'theme',
      'seller',
      'client',
      'bank',
      'issuedOn',
    ])
  ) {
    return null;
  }
  if (value['schema'] !== 1) return null;
  const { theme, seller, client, bank, issuedOn } = value;
  if (typeof issuedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(issuedOn)) {
    return null;
  }
  if (
    !isRecord(theme) ||
    !exactKeys(theme, ['primaryColor', 'accentColor', 'pricingStyle'])
  ) {
    return null;
  }
  const { primaryColor, accentColor, pricingStyle } = theme;
  if (
    typeof primaryColor !== 'string' ||
    typeof accentColor !== 'string' ||
    !HEX_COLOR.test(primaryColor) ||
    !HEX_COLOR.test(accentColor) ||
    (pricingStyle !== 'SIMPLE' && pricingStyle !== 'DETAILED')
  ) {
    return null;
  }
  if (
    !isRecord(seller) ||
    !exactKeys(seller, [
      'legalName',
      'addressLines',
      'trn',
      'phone',
      'additionalPhones',
      'email',
      'website',
    ])
  ) {
    return null;
  }
  const sellerLines = stringList(seller['addressLines'], 10);
  const extraPhones = stringList(seller['additionalPhones'], 5);
  const legalName = seller['legalName'];
  const sellerTrn = textOrNull(seller['trn'], 40);
  const sellerPhone = textOrNull(seller['phone'], 40);
  const sellerEmail = textOrNull(seller['email'], 254);
  const sellerWebsite = textOrNull(seller['website'], 200);
  if (
    sellerLines === null ||
    extraPhones === null ||
    typeof legalName !== 'string' ||
    sellerTrn === undefined ||
    sellerPhone === undefined ||
    sellerEmail === undefined ||
    sellerWebsite === undefined
  ) {
    return null;
  }
  if (
    !isRecord(client) ||
    !exactKeys(client, ['name', 'addressLines', 'city', 'country', 'trn'])
  ) {
    return null;
  }
  const clientLines = stringList(client['addressLines'], 10);
  const clientName = client['name'];
  const city = textOrNull(client['city'], 200);
  const country = textOrNull(client['country'], 200);
  const clientTrn = textOrNull(client['trn'], 40);
  if (
    clientLines === null ||
    typeof clientName !== 'string' ||
    city === undefined ||
    country === undefined ||
    clientTrn === undefined
  ) {
    return null;
  }
  let readBank: ProformaContent['bank'] = null;
  if (bank !== null) {
    if (
      !isRecord(bank) ||
      // Proformas issued before account number and branch existed have neither.
      !(
        exactKeys(bank, ['accountName', 'bankName', 'iban', 'swift']) ||
        exactKeys(bank, [
          'accountName',
          'bankName',
          'iban',
          'accountNumber',
          'branch',
          'swift',
        ])
      )
    ) {
      return null;
    }
    const accountName = bank['accountName'];
    const bankName = bank['bankName'];
    const iban = bank['iban'];
    const swift = textOrNull(bank['swift'], 11);
    const accountNumber =
      'accountNumber' in bank ? textOrNull(bank['accountNumber'], 34) : null;
    const branch = 'branch' in bank ? textOrNull(bank['branch'], 120) : null;
    if (
      typeof accountName !== 'string' ||
      typeof bankName !== 'string' ||
      typeof iban !== 'string' ||
      swift === undefined ||
      accountNumber === undefined ||
      branch === undefined
    ) {
      return null;
    }
    readBank = { accountName, bankName, iban, accountNumber, branch, swift };
  }
  return {
    schema: 1,
    theme: { primaryColor, accentColor, pricingStyle },
    seller: {
      legalName,
      addressLines: sellerLines,
      trn: sellerTrn,
      phone: sellerPhone,
      additionalPhones: extraPhones,
      email: sellerEmail,
      website: sellerWebsite,
    },
    client: {
      name: clientName,
      addressLines: clientLines,
      city,
      country,
      trn: clientTrn,
    },
    bank: readBank,
    issuedOn,
  };
}
