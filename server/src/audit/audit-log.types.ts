import type { AuditEntity } from '../generated/prisma/client';
import type { AuditKind } from './audit-kinds';

export type AuditValue =
  string | number | boolean | string[] | null | { json: string };

export type AuditChange = { field: string; from: AuditValue; to: AuditValue };

export type AuditPerson = { name: string; active: boolean };

export type AuditLogItem = {
  id: string;
  at: string;
  actor: { id: string; name: string; active: boolean } | null;
  action: string;
  kind: AuditKind;
  entity: AuditEntity;
  entityId: string;
  changes: AuditChange[];
};

export type AuditLogPage = {
  items: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
  people: Record<string, AuditPerson>;
};

export type AuditPersonOption = { id: string; name: string; active: boolean };
