import { fieldError } from '../common/errors/field-error';
import type { CatalogKind } from './catalog.types';

const MSG_GONE: Record<CatalogKind, string> = {
  SERVICE: 'This service no longer exists',
  PACKAGE: 'This package no longer exists',
};
const MSG_PICK_ARCHIVED: Record<CatalogKind, string> = {
  SERVICE: "Archived services can't be picked",
  PACKAGE: "Archived packages can't be picked",
};

export type CatalogLink = { kind: CatalogKind; id: string };

/**
 * The checks of a deal picking a catalog item (plan 18, 4.2), on what the
 * share-locked read found. `row` is null when the item is missing or belongs
 * to another company. An item the deal already links to may stay archived.
 * Throws 400 on `serviceId` / `packageId`.
 */
export function assertPickable(
  row: { archivedAt: Date | null } | null,
  target: CatalogLink,
  current: CatalogLink | null,
): void {
  const field = target.kind === 'SERVICE' ? 'serviceId' : 'packageId';
  if (row === null) throw fieldError(field, MSG_GONE[target.kind]);
  const alreadyLinked =
    current !== null &&
    current.kind === target.kind &&
    current.id === target.id;
  if (row.archivedAt !== null && !alreadyLinked) {
    throw fieldError(field, MSG_PICK_ARCHIVED[target.kind]);
  }
}
