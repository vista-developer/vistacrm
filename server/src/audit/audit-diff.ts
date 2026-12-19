import type {
  AuditCatalogItem,
  FieldMap,
  FieldValue,
  PermissionSnapshot,
  RoleChange,
} from './audit.types';

const PERMISSION_FLAGS = [
  'view',
  'create',
  'edit',
  'delete',
  'import',
  'export',
  'assign',
  'send',
  'configure',
] as const;

/** Plain, comparable form of a stored or submitted value. */
export function normalizeValue(value: unknown): FieldValue {
  if (typeof value === 'string') return value === '' ? null : value;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .sort();
  }
  if (isCatalogItem(value)) {
    return { kind: value.kind, id: value.id, name: value.name };
  }
  return null;
}

function isCatalogItem(value: unknown): value is AuditCatalogItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    (item.kind === 'SERVICE' || item.kind === 'PACKAGE') &&
    typeof item.id === 'string' &&
    typeof item.name === 'string'
  );
}

export function sameValue(a: FieldValue, b: FieldValue): boolean {
  if (isCatalogItem(a) && isCatalogItem(b)) {
    // A rename alone is not a change; the link is the same item.
    return a.kind === b.kind && a.id === b.id;
  }
  if (isCatalogItem(a) || isCatalogItem(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => item === b[i]);
  }
  return a === b;
}

/**
 * Old and new values of the fields that really changed. `next` holds only the
 * fields the write touches; `previous` holds the stored values read under a
 * row lock. Only allow-listed fields can enter. Null when nothing changed.
 */
export function diffFields(
  allowed: readonly string[],
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): { before: FieldMap; after: FieldMap } | null {
  const before: FieldMap = {};
  const after: FieldMap = {};
  for (const field of allowed) {
    if (!(field in next) || next[field] === undefined) continue;
    const from = normalizeValue(previous[field]);
    const to = normalizeValue(next[field]);
    if (sameValue(from, to)) continue;
    before[field] = from;
    after[field] = to;
  }
  return Object.keys(after).length === 0 ? null : { before, after };
}

/** Flags and scope of one role module, from a stored or submitted entry. */
export function snapshotPermission(entry: {
  module: string;
  scope: string;
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  import: boolean;
  export: boolean;
  assign: boolean;
  send: boolean;
  configure: boolean;
}): PermissionSnapshot {
  return {
    module: entry.module,
    scope: entry.scope,
    view: entry.view,
    create: entry.create,
    edit: entry.edit,
    delete: entry.delete,
    import: entry.import,
    export: entry.export,
    assign: entry.assign,
    send: entry.send,
    configure: entry.configure,
  };
}

function samePermission(a: PermissionSnapshot, b: PermissionSnapshot): boolean {
  return (
    a.scope === b.scope && PERMISSION_FLAGS.every((flag) => a[flag] === b[flag])
  );
}

export type RoleState = {
  name: string;
  description: string | null;
  permissions: PermissionSnapshot[];
};

/**
 * Changed parts of a role only: name, description, and the modules whose
 * scope or flags differ. Null when the role is saved as it was.
 */
export function diffRole(
  previous: RoleState,
  next: RoleState,
): { before: RoleChange; after: RoleChange } | null {
  const before: RoleChange = {};
  const after: RoleChange = {};
  if (previous.name !== next.name) {
    before.name = previous.name;
    after.name = next.name;
  }
  if ((previous.description ?? null) !== (next.description ?? null)) {
    before.description = previous.description ?? null;
    after.description = next.description ?? null;
  }
  const old = new Map(previous.permissions.map((p) => [p.module, p]));
  const beforePerms: PermissionSnapshot[] = [];
  const afterPerms: PermissionSnapshot[] = [];
  for (const entry of next.permissions) {
    const was = old.get(entry.module);
    if (was && samePermission(was, entry)) continue;
    if (was) beforePerms.push(was);
    afterPerms.push(entry);
  }
  if (afterPerms.length > 0) {
    before.permissions = beforePerms;
    after.permissions = afterPerms;
  }
  return Object.keys(after).length === 0 ? null : { before, after };
}

/**
 * Tag change for History, compared by id. Same ids: null (no entry, even if a
 * tag was renamed meanwhile). Otherwise both sides use the tag's current name
 * when it is on both sides, so a rename never looks like this person's edit.
 * `after` carries the current names; `before` may hold older ones.
 */
export function diffTagsById(
  before: readonly { id: string; name: string }[],
  after: readonly { id: string; name: string }[],
): { before: string[]; after: string[] } | null {
  const beforeIds = new Set(before.map((tag) => tag.id));
  const afterIds = new Set(after.map((tag) => tag.id));
  const same =
    beforeIds.size === afterIds.size &&
    [...beforeIds].every((id) => afterIds.has(id));
  if (same) return null;
  const current = new Map(after.map((tag) => [tag.id, tag.name]));
  return {
    before: before.map((tag) => current.get(tag.id) ?? tag.name).sort(),
    after: after.map((tag) => tag.name).sort(),
  };
}
