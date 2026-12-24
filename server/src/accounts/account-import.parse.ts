import { hasPermission } from '../common/authorization/has-permission';
import { ACCOUNT_INDUSTRIES, ACCOUNT_SIZES } from '../common/constants';
import {
  COMPANY_SIZE_LABELS,
  INDUSTRY_LABELS,
  labelsOf,
} from '../common/export/export-labels';
import {
  cleanTagName,
  normalizeCompanyName,
  normalizeDomain,
  normalizePhone,
  normalizeTagName,
  normalizeTrn,
  uniqueDomainOf,
} from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  MSG_CANNOT_ASSIGN,
  addProblems,
  optionOwnerProblem,
  given,
  splitTags,
  validateRow,
} from '../imports/import-parse';
import type {
  ImportColumn,
  ImportOptions,
  ParsedRow,
  RowProblem,
  TargetContext,
} from '../imports/import-target';
import type { ImportAssignee } from '../users/users.types';
import { CreateAccountDto } from './dto/account-fields.dto';

const MODULE = PermissionModule.ACCOUNTS;

export const ACCOUNT_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    field: 'name',
    label: 'Name',
    aliases: ['company', 'company name'],
    required: true,
  },
  { field: 'website', label: 'Website', aliases: ['domain'], required: false },
  {
    field: 'phone',
    label: 'Phone',
    aliases: [
      'mobile',
      'phone number',
      'mobile number',
      'phone no',
      'telephone',
    ],
    required: false,
  },
  {
    field: 'industry',
    label: 'Industry',
    aliases: [],
    required: false,
    choices: labelsOf(INDUSTRY_LABELS),
  },
  {
    field: 'size',
    label: 'Size',
    aliases: [],
    required: false,
    choices: labelsOf(COMPANY_SIZE_LABELS),
  },
  { field: 'trn', label: 'TRN', aliases: [], required: false },
  {
    field: 'tradeLicenseNumber',
    label: 'Trade license',
    aliases: ['trade license number', 'trade licence'],
    required: false,
  },
  {
    field: 'addressLine1',
    label: 'Address line 1',
    aliases: ['address'],
    required: false,
  },
  {
    field: 'addressLine2',
    label: 'Address line 2',
    aliases: [],
    required: false,
  },
  { field: 'city', label: 'City', aliases: [], required: false },
  {
    field: 'region',
    label: 'Region',
    aliases: ['emirate', 'state'],
    required: false,
  },
  {
    field: 'postalCode',
    label: 'Postal code',
    aliases: ['po box', 'zip'],
    required: false,
  },
  { field: 'country', label: 'Country', aliases: [], required: false },
  { field: 'owner', label: 'Assigned to', aliases: ['owner'], required: false },
  { field: 'tags', label: 'Tags', aliases: [], required: false },
];

const LABELS: Record<string, string> = {
  name: 'Name',
  website: 'Website',
  phone: 'Phone',
  industry: 'Industry',
  size: 'Size',
  trn: 'TRN',
  tradeLicenseNumber: 'Trade license',
  addressLine1: 'Address line 1',
  addressLine2: 'Address line 2',
  city: 'City',
  region: 'Region',
  postalCode: 'Postal code',
  country: 'Country',
  ownerId: 'Assigned to',
  tagNames: 'Tags',
};

const FIELDS: Record<string, string> = { ownerId: 'owner', tagNames: 'tags' };

const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_BAD_WEBSITE = 'Enter a valid website';
const MSG_BAD_INDUSTRY = 'Choose a valid industry';
const MSG_BAD_SIZE = 'Choose a valid size';
const MSG_BAD_COUNTRY = 'Choose a valid country';
const MSG_NEW_TAG =
  'A tag in this row does not exist yet. Ask someone who manages tags to add it';

export type AccountPayload = { dto: CreateAccountDto; ownerId: string };

export type AccountContext = {
  user: AuthUser;
  options: ImportOptions;
  people: Map<string, ImportAssignee>;
  unknownTags: Set<string>;
};

export function isAccountPayload(
  value: object | null,
): value is AccountPayload {
  return value !== null && 'dto' in value && 'ownerId' in value;
}

export function isAccountContext(ctx: TargetContext): ctx is AccountContext {
  return 'people' in ctx && 'unknownTags' in ctx && 'user' in ctx;
}

const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

/** Country name (English) or ISO-2 code to the code; built once. */
let countries: { codes: Set<string>; names: Map<string, string> } | null = null;

function countryTable(): { codes: Set<string>; names: Map<string, string> } {
  if (countries !== null) return countries;
  const codes = new Set<string>();
  const names = new Map<string, string>();
  for (let a = 65; a <= 90; a += 1) {
    for (let b = 65; b <= 90; b += 1) {
      const code = String.fromCharCode(a, b);
      let name: string | undefined;
      try {
        name = REGION_NAMES.of(code);
      } catch {
        name = undefined;
      }
      if (name === undefined || name === code || name === 'Unknown Region') {
        continue;
      }
      codes.add(code);
      names.set(name.toLowerCase(), code);
    }
  }
  countries = { codes, names };
  return countries;
}

/** The country code for a name or code; undefined when unknown. */
export function countryCodeOf(text: string): string | undefined {
  const table = countryTable();
  const upper = text.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(upper))
    return table.codes.has(upper) ? upper : undefined;
  return table.names.get(text.trim().toLowerCase());
}

function key(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/** The industry code for a label or a code; undefined when unknown. */
export function industryCodeOf(text: string): string | undefined {
  const wanted = key(text);
  return ACCOUNT_INDUSTRIES.find(
    (code) =>
      key(code) === wanted || key(INDUSTRY_LABELS[code] ?? code) === wanted,
  );
}

/** The size code for a label or a code; undefined when unknown. */
export function sizeCodeOf(text: string): string | undefined {
  const wanted = text.trim();
  return ACCOUNT_SIZES.find((code) => code === wanted);
}

export function parseAccountRow(
  raw: Record<string, string>,
  row: number,
  ctx: TargetContext,
): ParsedRow {
  if (!isAccountContext(ctx)) throw new Error('Wrong import context');
  const problems: RowProblem[] = [];
  const website = given(raw.website);
  const phone = given(raw.phone);
  const name = given(raw.name);

  let industry: string | undefined;
  const industryText = given(raw.industry);
  if (industryText !== undefined) {
    industry = industryCodeOf(industryText);
    if (industry === undefined) {
      problems.push({ field: 'industry', message: MSG_BAD_INDUSTRY });
    }
  }
  let size: string | undefined;
  const sizeText = given(raw.size);
  if (sizeText !== undefined) {
    size = sizeCodeOf(sizeText);
    if (size === undefined) {
      problems.push({ field: 'size', message: MSG_BAD_SIZE });
    }
  }
  let country: string | undefined;
  const countryText = given(raw.country);
  if (countryText !== undefined) {
    country = countryCodeOf(countryText);
    if (country === undefined) {
      problems.push({ field: 'country', message: MSG_BAD_COUNTRY });
    }
  }

  let ownerId = ctx.options.ownerId ?? ctx.user.id;
  const optionProblem =
    given(raw.owner) === undefined
      ? optionOwnerProblem(
          ctx.options.ownerId,
          ctx.user.id,
          hasPermission(ctx.user, MODULE, 'assign'),
        )
      : null;
  if (optionProblem !== null) problems.push(optionProblem);
  const owner = given(raw.owner);
  if (owner !== undefined) {
    const found = ctx.people.get(owner.toLowerCase());
    if (found === undefined) {
      problems.push({
        field: 'owner',
        message: 'No active person has this email or name',
      });
    } else if (found === 'AMBIGUOUS') {
      problems.push({
        field: 'owner',
        message: 'More than one person has this name. Use their email',
      });
    } else if (found.id !== ctx.user.id) {
      if (!hasPermission(ctx.user, MODULE, 'assign')) {
        problems.push({
          field: 'owner',
          message: MSG_CANNOT_ASSIGN,
        });
      } else if (!found.assignable) {
        problems.push({
          field: 'owner',
          message: 'This person cannot be given these companies',
        });
      } else {
        ownerId = found.id;
      }
    } else {
      ownerId = found.id;
    }
  }

  const tagNames = splitTags(raw.tags ?? '');
  if (
    tagNames?.some((tag) =>
      ctx.unknownTags.has(normalizeTagName(cleanTagName(tag))),
    )
  ) {
    problems.push({ field: 'tags', message: MSG_NEW_TAG });
  }

  const checked = validateRow(
    CreateAccountDto,
    {
      name,
      website,
      phone,
      industry,
      size,
      trn: given(raw.trn),
      tradeLicenseNumber: given(raw.tradeLicenseNumber),
      addressLine1: given(raw.addressLine1),
      addressLine2: given(raw.addressLine2),
      city: given(raw.city),
      region: given(raw.region),
      postalCode: given(raw.postalCode),
      country,
      tagNames,
    },
    LABELS,
    FIELDS,
  );
  addProblems(problems, checked.problems);

  const domain = website === undefined ? null : normalizeDomain(website);
  if (website !== undefined && domain === null) {
    problems.push({ field: 'website', message: MSG_BAD_WEBSITE });
  }
  if (phone !== undefined && !normalizePhone(phone).valid) {
    problems.push({ field: 'phone', message: MSG_BAD_PHONE });
  }
  if (problems.length > 0 || checked.dto === null) {
    return { row, problems, payload: null, ownerId: null, keys: [] };
  }
  const keys: ParsedRow['keys'] = [];
  const unique = domain === null ? null : uniqueDomainOf(domain);
  if (unique !== null) keys.push({ key: `domain:${unique}`, label: 'website' });
  // Name alone or TRN alone is only a warning on the form, not a duplicate.
  const trn =
    checked.dto.trn === undefined || checked.dto.trn === null
      ? null
      : normalizeTrn(checked.dto.trn);
  const nameKey = name === undefined ? '' : normalizeCompanyName(name);
  if (trn !== null && nameKey !== '') {
    keys.push({ key: `nametrn:${nameKey}|${trn}`, label: 'name and TRN' });
  }
  const payload: AccountPayload = { dto: checked.dto, ownerId };
  return { row, problems: [], payload, ownerId, keys };
}
