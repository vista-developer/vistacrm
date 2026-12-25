import {
  ACCOUNT_REFERENCE_FIELDS,
  CONTACT_REFERENCE_FIELDS,
  DELETED_SOURCE_LABEL,
  AUDIT_FIELD_ALLOW_LIST,
  type AuditAction,
  type HistoryAction,
  type HistoryChange,
  type HistoryItem,
  type HistoryValue,
  type Via,
} from './audit.types';
import { asFileKind, fileKindOfName, type FileKind } from '../common/file-kind';
import { UNDO_KINDS, type UndoKind } from '../common/undo';
import { ActivityType } from '../generated/prisma/client';
import type { PersonRef } from '../users/users.types';

export type HistoryRow = {
  id: string;
  action: string;
  createdAt: Date;
  actorId: string | null;
  before: unknown;
  after: unknown;
};

const VERB_TO_HISTORY: Record<string, HistoryAction> = {
  created: 'CREATED',
  converted: 'CONVERTED',
  conversion_undone: 'CONVERSION_UNDONE',
  updated: 'UPDATED',
  archived: 'ARCHIVED',
  unarchived: 'UNARCHIVED',
  reassigned: 'REASSIGNED',
  assignment_kept: 'ASSIGNMENT_KEPT',
  note_edited: 'ACTIVITY_EDITED',
  note_deleted: 'ACTIVITY_DELETED',
  activity_edited: 'ACTIVITY_EDITED',
  activity_deleted: 'ACTIVITY_DELETED',
  file_added: 'FILE_ADDED',
  file_renamed: 'FILE_RENAMED',
  file_deleted: 'FILE_DELETED',
};

const VIA_VALUES: readonly Via[] = ['DIRECT', 'COMPANY', 'HANDOVER'];

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Kinds listed in an undo row; anything else is dropped. */
function deletedKindsOf(value: unknown): UndoKind[] {
  if (!Array.isArray(value)) return [];
  return UNDO_KINDS.filter((kind) => value.includes(kind));
}

/** Only plain display values pass; anything else becomes null. */
function toHistoryValue(value: unknown): HistoryValue {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return null;
}

const ACTIVITY_TYPES: readonly ActivityType[] = Object.values(ActivityType);

/**
 * Type of the activity behind an edited or deleted entry. Rows written before
 * plan 14 (`lead.note_*`) were always notes and carry no type.
 */
function activityTypeOf(
  action: string,
  kind: HistoryAction,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): ActivityType | null {
  if (kind !== 'ACTIVITY_EDITED' && kind !== 'ACTIVITY_DELETED') return null;
  if (action.endsWith('.note_edited') || action.endsWith('.note_deleted')) {
    return ActivityType.NOTE;
  }
  const raw = asString((kind === 'ACTIVITY_EDITED' ? after : before).type);
  return ACTIVITY_TYPES.find((type) => type === raw) ?? null;
}

export function historyActionOf(action: string): HistoryAction | null {
  const verb = action.split('.')[1];
  return verb === undefined ? null : (VERB_TO_HISTORY[verb] ?? null);
}

/** Ids of users, companies, contacts and lead sources a page of rows refers to. */
export function collectHistoryRefs(rows: HistoryRow[]): {
  userIds: string[];
  accountIds: string[];
  contactIds: string[];
  sourceIds: string[];
} {
  const userIds = new Set<string>();
  const accountIds = new Set<string>();
  const contactIds = new Set<string>();
  const sourceIds = new Set<string>();
  for (const row of rows) {
    if (row.actorId) userIds.add(row.actorId);
    const kind = historyActionOf(row.action);
    const before = asObject(row.before);
    const after = asObject(row.after);
    if (kind === 'ASSIGNMENT_KEPT') {
      const kept = asString(after.ownerId);
      if (kept) userIds.add(kept);
    }
    if (kind === 'REASSIGNED') {
      const from = asString(before.ownerId);
      const to = asString(after.ownerId);
      if (from) userIds.add(from);
      if (to) userIds.add(to);
    }
    if (kind === 'UPDATED') {
      for (const field of ACCOUNT_REFERENCE_FIELDS) {
        const from = asString(before[field]);
        const to = asString(after[field]);
        if (from) accountIds.add(from);
        if (to) accountIds.add(to);
      }
      for (const field of CONTACT_REFERENCE_FIELDS) {
        const from = asString(before[field]);
        const to = asString(after[field]);
        if (from) contactIds.add(from);
        if (to) contactIds.add(to);
      }
      const fromSource = asString(before.sourceId);
      const toSource = asString(after.sourceId);
      if (fromSource) sourceIds.add(fromSource);
      if (toSource) sourceIds.add(toSource);
    }
  }
  return {
    userIds: [...userIds],
    accountIds: [...accountIds],
    contactIds: [...contactIds],
    sourceIds: [...sourceIds],
  };
}

function changesOf(
  action: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  accountNames: Map<string, string>,
  sourceNames: Map<string, string>,
  contactNames: Map<string, string>,
): HistoryChange[] {
  const allowed = AUDIT_FIELD_ALLOW_LIST[action as AuditAction] ?? [];
  const changes: HistoryChange[] = [];
  for (const field of allowed) {
    if (!(field in after)) continue;
    const change: HistoryChange = {
      field,
      from: toHistoryValue(before[field]),
      to: toHistoryValue(after[field]),
    };
    if (field === 'sourceId') {
      // Current name; a source that is gone reads "Deleted source".
      const fromId = asString(before[field]);
      const toId = asString(after[field]);
      change.from =
        fromId === null
          ? null
          : (sourceNames.get(fromId) ?? DELETED_SOURCE_LABEL);
      change.to =
        toId === null ? null : (sourceNames.get(toId) ?? DELETED_SOURCE_LABEL);
    } else if (
      ACCOUNT_REFERENCE_FIELDS.includes(field) ||
      CONTACT_REFERENCE_FIELDS.includes(field)
    ) {
      // Names only for companies and contacts the reader can see; no id and no
      // name otherwise.
      const names = CONTACT_REFERENCE_FIELDS.includes(field)
        ? contactNames
        : accountNames;
      const fromId = asString(before[field]);
      const toId = asString(after[field]);
      const fromName = fromId === null ? undefined : names.get(fromId);
      const toName = toId === null ? undefined : names.get(toId);
      change.from = fromName ?? null;
      change.to = toName ?? null;
      if (fromId !== null && fromName === undefined) change.fromHidden = true;
      if (toId !== null && toName === undefined) change.toHidden = true;
    }
    changes.push(change);
  }
  return changes;
}

/**
 * The kind of file a file row is about. New rows store it; lead rows written
 * before file names were kept out of history (plan 16, 5.7) have the extension
 * of the name instead, which is read here and never sent.
 */
function fileKindOf(
  kind: HistoryAction,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): FileKind | null {
  if (
    kind !== 'FILE_ADDED' &&
    kind !== 'FILE_RENAMED' &&
    kind !== 'FILE_DELETED'
  ) {
    return null;
  }
  const payload = kind === 'FILE_DELETED' ? before : after;
  const stored = asFileKind(payload.kind);
  if (stored !== null) return stored;
  const oldName = asString(payload.fileName);
  return oldName === null ? null : fileKindOfName(oldName);
}

/** Display form of stored rows. Unknown actions and keys are dropped. */
export function toHistoryItems(
  rows: HistoryRow[],
  users: Map<string, PersonRef>,
  accountNames: Map<string, string>,
  sourceNames: Map<string, string> = new Map(),
  contactNames: Map<string, string> = new Map(),
): HistoryItem[] {
  const items: HistoryItem[] = [];
  for (const row of rows) {
    const kind = historyActionOf(row.action);
    if (kind === null) continue;
    const before = asObject(row.before);
    const after = asObject(row.after);
    const via = asString(after.via);
    items.push({
      id: row.id,
      action: kind,
      at: row.createdAt.toISOString(),
      actor: row.actorId ? (users.get(row.actorId) ?? null) : null,
      changes:
        kind === 'UPDATED'
          ? changesOf(
              row.action,
              before,
              after,
              accountNames,
              sourceNames,
              contactNames,
            )
          : [],
      fromOwner:
        kind === 'REASSIGNED'
          ? (users.get(asString(before.ownerId) ?? '') ?? null)
          : null,
      toOwner:
        kind === 'REASSIGNED' || kind === 'ASSIGNMENT_KEPT'
          ? (users.get(asString(after.ownerId) ?? '') ?? null)
          : null,
      via:
        kind === 'REASSIGNED' && VIA_VALUES.some((v) => v === via)
          ? (via as Via)
          : null,
      fileKind: fileKindOf(kind, before, after),
      deletedKinds:
        kind === 'CONVERSION_UNDONE' ? deletedKindsOf(after.deleted) : [],
      activityType: activityTypeOf(row.action, kind, before, after),
    });
  }
  return items;
}
