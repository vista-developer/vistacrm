import { isEmail } from 'class-validator';
import { hasPermission } from '../common/authorization/has-permission';
import {
  cleanTagName,
  normalizeDomain,
  normalizePhone,
  normalizeTagName,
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
import { CreateContactDto } from './dto/contact-fields.dto';

const MODULE = PermissionModule.CONTACTS;

export const CONTACT_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    field: 'firstName',
    label: 'First name',
    aliases: ['firstname', 'given name'],
    required: true,
  },
  {
    field: 'lastName',
    label: 'Last name',
    aliases: ['lastname', 'surname', 'family name'],
    required: false,
  },
  {
    field: 'email',
    label: 'Email',
    aliases: ['e-mail', 'e-mail address', 'email address'],
    required: false,
  },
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
    field: 'jobTitle',
    label: 'Job title',
    aliases: ['title'],
    required: false,
  },
  {
    field: 'company',
    label: 'Company',
    aliases: ['company name', 'account'],
    required: false,
  },
  { field: 'owner', label: 'Assigned to', aliases: ['owner'], required: false },
  { field: 'tags', label: 'Tags', aliases: [], required: false },
];

const LABELS: Record<string, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  phone: 'Phone',
  jobTitle: 'Job title',
  accountId: 'Company',
  tagNames: 'Tags',
};

const FIELDS: Record<string, string> = {
  accountId: 'company',
  tagNames: 'tags',
};

const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_NO_COMPANY =
  'Company not found. Import companies first or leave Company empty';
const MSG_MANY_COMPANIES = 'More than one company has this name';
const MSG_NEW_TAG =
  'A tag in this row does not exist yet. Ask someone who manages tags to add it';

export type ContactPayload = {
  dto: CreateContactDto;
  assigneeId: string | undefined;
};

export type ContactContext = {
  user: AuthUser;
  options: ImportOptions;
  people: Map<string, ImportAssignee>;
  unknownTags: Set<string>;
  byName: Map<string, string[]>;
  byDomain: Map<string, string[]>;
};

export function isContactPayload(
  value: object | null,
): value is ContactPayload {
  return value !== null && 'dto' in value && 'assigneeId' in value;
}

export function isContactContext(ctx: TargetContext): ctx is ContactContext {
  return 'byName' in ctx && 'byDomain' in ctx && 'people' in ctx;
}

export function parseContactRow(
  raw: Record<string, string>,
  row: number,
  ctx: TargetContext,
): ParsedRow {
  if (!isContactContext(ctx)) throw new Error('Wrong import context');
  const problems: RowProblem[] = [];
  const email = given(raw.email);
  const phone = given(raw.phone);

  let accountId: string | undefined;
  const company = given(raw.company);
  if (company !== undefined) {
    const named = ctx.byName.get(company.trim().toLowerCase()) ?? [];
    const domain = normalizeDomain(company);
    const hosted =
      domain === null
        ? []
        : (ctx.byDomain.get(uniqueDomainOf(domain) ?? domain) ?? []);
    const matches = named.length > 0 ? named : hosted;
    if (matches.length === 0) {
      problems.push({ field: 'company', message: MSG_NO_COMPANY });
    } else if (matches.length > 1) {
      problems.push({ field: 'company', message: MSG_MANY_COMPANIES });
    } else {
      accountId = matches[0];
    }
  }

  // Without a named owner the contact follows its company's owner, as on the form.
  let assigneeId: string | undefined = ctx.options.ownerId;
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
          message: 'This person cannot be given these contacts',
        });
      } else {
        assigneeId = found.id;
      }
    } else {
      assigneeId = found.id;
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
    CreateContactDto,
    {
      firstName: given(raw.firstName),
      lastName: given(raw.lastName),
      email,
      phone,
      jobTitle: given(raw.jobTitle),
      accountId,
      tagNames,
    },
    LABELS,
    FIELDS,
  );
  addProblems(problems, checked.problems);
  if (phone !== undefined && !normalizePhone(phone).valid) {
    problems.push({ field: 'phone', message: MSG_BAD_PHONE });
  }
  if (problems.length > 0 || checked.dto === null) {
    return { row, problems, payload: null, ownerId: null, keys: [] };
  }
  const keys: ParsedRow['keys'] = [];
  if (email !== undefined && isEmail(email, { allow_utf8_local_part: false })) {
    keys.push({ key: `email:${email.toLowerCase()}`, label: 'email' });
  }
  const payload: ContactPayload = { dto: checked.dto, assigneeId };
  return { row, problems: [], payload, ownerId: assigneeId ?? null, keys };
}
