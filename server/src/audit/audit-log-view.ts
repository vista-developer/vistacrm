import type { AuditChange, AuditValue } from './audit-log.types';
import { FORBIDDEN_KEY } from './audit.service';

/** Longest compact JSON shown for a value that is not a plain one. */
export const AUDIT_JSON_MAX = 2000;

/** Keys whose values are user ids; the viewer names them from the staff list. */
export const AUDIT_USER_ID_KEYS: readonly string[] = [
  'ownerId',
  'assigneeId',
  'assigneeIds',
  'managerId',
  'reportingManagerId',
  'previousOwnerId',
  'newOwnerId',
  'fromOwnerId',
  'toOwnerId',
  'memberIds',
  'authorId',
  'createdById',
  'uploadedById',
];

/** Keys that hold user ids in a team row (`team.members_changed`). */
export const AUDIT_TEAM_USER_ID_KEYS: readonly string[] = ['added', 'removed'];

const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asMap(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** A stored value in a form the screen can show; long or nested ones as compact JSON. */
export function toAuditValue(value: unknown): AuditValue {
  if (value === null || value === undefined) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (
    Array.isArray(value) &&
    value.every((item): item is string => typeof item === 'string')
  ) {
    return value;
  }
  let json: string;
  try {
    json = JSON.stringify(value) ?? 'null';
  } catch {
    json = '[unreadable]';
  }
  if (json.length > AUDIT_JSON_MAX) {
    json = `${json.slice(0, AUDIT_JSON_MAX)}…`;
  }
  return { json };
}

/**
 * The fields of a row: the union of before and after keys in stored order.
 * Keys that look like secrets are dropped even if an old row held one.
 */
export function toAuditChanges(before: unknown, after: unknown): AuditChange[] {
  const from = asMap(before);
  const to = asMap(after);
  const fields: string[] = [];
  for (const key of [...Object.keys(from), ...Object.keys(to)]) {
    if (!fields.includes(key) && !FORBIDDEN_KEY.test(key)) fields.push(key);
  }
  return fields.map((field) => ({
    field,
    from: toAuditValue(from[field]),
    to: toAuditValue(to[field]),
  }));
}

/**
 * User ids found in the known keys of a row's before and after (team rows
 * also in `added` and `removed`). Only UUID-shaped strings are kept, so a
 * malformed stored value cannot break the lookup.
 */
export function userIdsIn(
  before: unknown,
  after: unknown,
  entity?: string,
): string[] {
  const keys =
    entity === 'TEAM'
      ? [...AUDIT_USER_ID_KEYS, ...AUDIT_TEAM_USER_ID_KEYS]
      : AUDIT_USER_ID_KEYS;
  const ids = new Set<string>();
  const add = (value: unknown): void => {
    if (typeof value === 'string' && UUID_SHAPE.test(value)) ids.add(value);
  };
  for (const map of [asMap(before), asMap(after)]) {
    for (const key of keys) {
      const value = map[key];
      if (Array.isArray(value)) value.forEach(add);
      else add(value);
    }
  }
  return [...ids];
}
