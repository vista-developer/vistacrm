import type { CurrencyOptions } from './currencies';
import type { FollowUpPlanSetting } from './follow-up-plan';

export type { CurrencyOptions };

/** Mirrored in client/src/types/index.ts. */
export type CurrencySettings = CurrencyOptions & {
  /** Supported, not active, sorted. */
  available: string[];
};

/** The follow-up plan as the settings page reads and saves it. */
export type FollowUpPlanSettings = FollowUpPlanSetting & {
  /** Null until the first save. Sent back on save to detect another editor. */
  updatedAt: string | null;
};

/** The QUOTATIONS setting as the settings page reads it (plan 19, 4.3), before the number preview. */
export type QuotationSettingsRead = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
  validityDays: number;
  emailSubject: string;
  emailMessage: string;
  /** Null until the first save. */
  updatedAt: string | null;
};

/** The PERIOD_PROFORMAS setting as the settings page reads it (plan 23, 4.3). */
export type PeriodProformaSettingsRead = {
  auto: boolean;
  daysBefore: number;
  sendTime: string;
  updatedAt: string | null;
};

/** The PROFORMAS setting as the settings page reads it (plan 20, 4.5), before the number preview. */
export type ProformaSettingsRead = {
  prefix: string;
  numberPattern: string;
  sequenceDigits: number;
  resetEvery: 'YEAR' | 'MONTH' | 'NEVER';
  dueDays: number;
  emailSubject: string;
  emailMessage: string;
  /** Null until the first save. */
  updatedAt: string | null;
};

/** The bank details a proforma prints (plan 20, 4.5). Mirrored in client/src/types/index.ts. */
export type CompanyBank = {
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    accountNumber: string | null;
    branch: string | null;
    swift: string | null;
  } | null;
  /** Null until the first save. */
  updatedAt: string | null;
};

/** The logo as the API shows it: never the storage key. */
export type LogoInfo = {
  contentType: 'image/png' | 'image/jpeg';
  byteSize: number;
  width: number;
  height: number;
  uploadedAt: string;
};

/** Mirrored in client/src/types/index.ts. */
export type CompanySettings = {
  legalName: string;
  addressLines: string[];
  trn: string | null;
  phone: string | null;
  additionalPhones: string[];
  email: string | null;
  /** Optional contact for privacy requests; null means the company email. */
  privacyEmail: string | null;
  website: string | null;
  vatRate: string;
  logo: LogoInfo | null;
  /** The later of the profile and VAT stamps; null until the first save. */
  updatedAt: string | null;
};

/** What the public legal pages show (plan 28, 4.4a): six fields, nothing else. */
export type PublicLegalEntity = {
  legalName: string;
  addressLines: string[];
  email: string | null;
  /** Falls back to `email`. */
  privacyEmail: string | null;
  phone: string | null;
  website: string | null;
};

/** The part of a multer file the logo upload reads. */
export type UploadedLogoFile = {
  buffer: Buffer;
  originalname: string;
  size: number;
};

/** What the logo preview route streams. */
export type LogoDownload = {
  stream: import('node:stream').Readable;
  contentType: string;
  size: number;
};
