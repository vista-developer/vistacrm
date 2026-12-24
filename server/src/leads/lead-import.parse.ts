import { isEmail } from 'class-validator';
import { hasPermission } from '../common/authorization/has-permission';
import {
  cleanTagName,
  normalizePhone,
  normalizeTagName,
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
import { CreateLeadDto } from './dto/lead-fields.dto';

const MODULE = PermissionModule.LEADS;

export const LEAD_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    field: 'name',
    label: 'Name',
    aliases: ['full name', 'lead name'],
    required: true,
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
    field: 'companyName',
    label: 'Company name',
    aliases: ['company'],
    required: false,
  },
  {
    field: 'jobTitle',
    label: 'Job title',
    aliases: ['title'],
    required: false,
  },
  {
    field: 'requirement',
    label: 'Requirement',
    aliases: ['notes', 'requirement details'],
    required: false,
  },
  {
    field: 'source',
    label: 'Source',
    aliases: ['lead source'],
    required: false,
  },
  {
    field: 'owner',
    label: 'Assigned to',
    aliases: ['owner'],
    required: false,
  },
  { field: 'tags', label: 'Tags', aliases: [], required: false },
];

const LABELS: Record<string, string> = {
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  companyName: 'Company name',
  jobTitle: 'Job title',
  requirement: 'Requirement',
  sourceId: 'Source',
  ownerId: 'Assigned to',
  tagNames: 'Tags',
};

const FIELDS: Record<string, string> = {
  sourceId: 'source',
  ownerId: 'owner',
  tagNames: 'tags',
};

const MSG_NEEDS_CONTACT = 'Enter a phone number or an email';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_BAD_SOURCE = 'This source does not exist or is switched off';
export const MSG_NO_SOURCE = 'Choose a source for rows without one';
const MSG_NEW_TAG =
  'A tag in this row does not exist yet. Ask someone who manages tags to add it';

export type LeadPayload = { dto: CreateLeadDto; ownerId: string };

export type LeadContext = {
  user: AuthUser;
  options: ImportOptions;
  sources: Map<string, string>;
  people: Map<string, ImportAssignee>;
  unknownTags: Set<string>;
};

export function isLeadPayload(value: object | null): value is LeadPayload {
  return value !== null && 'dto' in value && 'ownerId' in value;
}

export function isLeadContext(ctx: TargetContext): ctx is LeadContext {
  return 'sources' in ctx && 'people' in ctx && 'unknownTags' in ctx;
}

export function parseLeadRow(
  raw: Record<string, string>,
  row: number,
  ctx: TargetContext,
): ParsedRow {
  if (!isLeadContext(ctx)) throw new Error('Wrong import context');
  const problems: RowProblem[] = [];
  const email = given(raw.email);
  const phone = given(raw.phone);

  let sourceId: string | undefined;
  const source = given(raw.source);
  if (source === undefined) {
    sourceId = ctx.options.defaultSourceId;
  } else {
    sourceId = ctx.sources.get(source.toLowerCase());
    if (sourceId === undefined) {
      problems.push({ field: 'source', message: MSG_BAD_SOURCE });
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
          message: 'This person cannot be given these leads',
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
    tagNames?.some((name) =>
      ctx.unknownTags.has(normalizeTagName(cleanTagName(name))),
    )
  ) {
    problems.push({ field: 'tags', message: MSG_NEW_TAG });
  }

  const checked = validateRow(
    CreateLeadDto,
    {
      name: given(raw.name),
      email,
      phone,
      companyName: given(raw.companyName),
      jobTitle: given(raw.jobTitle),
      requirement: given(raw.requirement),
      sourceId,
      ownerId,
      tagNames,
    },
    LABELS,
    FIELDS,
  );
  addProblems(problems, checked.problems);

  const phoneResult = phone === undefined ? null : normalizePhone(phone);
  if (phoneResult !== null && !phoneResult.valid) {
    problems.push({ field: 'phone', message: MSG_BAD_PHONE });
  }
  if (email === undefined && phone === undefined) {
    problems.push({ field: 'phone', message: MSG_NEEDS_CONTACT });
  }
  if (problems.length > 0 || checked.dto === null) {
    return { row, problems, payload: null, ownerId: null, keys: [] };
  }
  const keys: ParsedRow['keys'] = [];
  if (email !== undefined && isEmail(email, { allow_utf8_local_part: false })) {
    keys.push({ key: `email:${email.toLowerCase()}`, label: 'email' });
  }
  if (phoneResult?.valid) {
    keys.push({ key: `phone:${phoneResult.e164}`, label: 'phone' });
  }
  const payload: LeadPayload = { dto: checked.dto, ownerId };
  return { row, problems: [], payload, ownerId, keys };
}
