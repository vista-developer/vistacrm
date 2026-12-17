import { ConflictException, NotFoundException } from '@nestjs/common';
import type { HandoverEntity, ReassignEntity } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import type { Via } from '../audit/audit.types';

export type RecordOwner = { id: string; ownerId: string };
export type MovedRecord = { id: string; fromOwnerId: string };
export type SkipReason = 'NOT_FOUND' | 'OWNER_CHANGED' | 'SAME_OWNER';
export type RecordMove = {
  moved: MovedRecord[];
  skipped: { id: string; reason: SkipReason }[];
};

export type ReassignResult = {
  moved: number;
  contactsMoved: number;
  skipped: RecordMove['skipped'];
};
export type HandOverResult = { moved: number; remaining: number };
export type OwnedSummary = {
  items: { entity: HandoverEntity; count: number; canMove: boolean }[];
  complete: boolean;
};

export interface OwnedRecords {
  reassign(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    records: RecordOwner[],
    newOwnerId: string,
    via: Via,
  ): Promise<RecordMove>;
  ownedIds(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
    limit: number,
  ): Promise<string[]>;
  countOwned(
    db: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
  ): Promise<number>;
}

const ENTITY_LABELS: Record<ReassignEntity, { one: string; many: string }> = {
  ACCOUNTS: { one: 'Company', many: 'Companies' },
  CONTACTS: { one: 'Contact', many: 'Contacts' },
  LEADS: { one: 'Lead', many: 'Leads' },
  DEALS: { one: 'Deal', many: 'Deals' },
};

export function noRecordsMoved(
  entity: ReassignEntity,
  skipped: RecordMove['skipped'],
): NotFoundException | ConflictException {
  if (skipped.every(({ reason }) => reason === 'NOT_FOUND')) {
    const labels = ENTITY_LABELS[entity];
    const label = skipped.length === 1 ? labels.one : labels.many;
    return new NotFoundException(`${label} not found`);
  }
  if (skipped.some(({ reason }) => reason === 'OWNER_CHANGED')) {
    return new ConflictException(
      'Someone just changed the assignment. Reload and try again.',
    );
  }
  return new ConflictException(
    'The selected records are already assigned to this person.',
  );
}

export function classifySkipped(
  records: RecordOwner[],
  visible: RecordOwner[],
  newOwnerId: string,
): RecordMove['skipped'] {
  const owners = new Map(visible.map(({ id, ownerId }) => [id, ownerId]));
  return records.map(({ id, ownerId }): RecordMove['skipped'][number] => {
    const current = owners.get(id);
    if (current === undefined) return { id, reason: 'NOT_FOUND' };
    return {
      id,
      reason:
        current === ownerId && current === newOwnerId
          ? 'SAME_OWNER'
          : 'OWNER_CHANGED',
    };
  });
}
