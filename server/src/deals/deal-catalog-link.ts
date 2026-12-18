import { ForbiddenException } from '@nestjs/common';
import type { CatalogLink } from '../catalog/catalog-pick';
import { fieldError } from '../common/errors/field-error';

export const MSG_LINK_BOTH = 'Choose a service or a package, not both';
export const MSG_NO_CATALOG = "You can't pick from the catalog";

export type DealLink = { serviceId: string | null; packageId: string | null };

export type LinkRequest = {
  serviceId?: string | null | undefined;
  packageId?: string | null | undefined;
};

export type LinkResolution = {
  next: DealLink;
  changed: boolean;
  /** The item newly set, to lock and check; null when the link is cleared or kept. */
  target: CatalogLink | null;
};

/**
 * What the deal links to after the request (plan 18, 4.2). `undefined` keeps
 * the stored value, `null` clears it, and setting one id clears the other, so
 * switching from a service to a package needs only `packageId`. Both ids
 * non-null in one request is a 400 on `serviceId`.
 */
export function resolveLink(
  current: DealLink,
  request: LinkRequest,
): LinkResolution {
  if (
    typeof request.serviceId === 'string' &&
    typeof request.packageId === 'string'
  ) {
    throw fieldError('serviceId', MSG_LINK_BOTH);
  }
  const next: DealLink = { ...current };
  if (request.serviceId !== undefined) {
    next.serviceId = request.serviceId;
    if (request.serviceId !== null) next.packageId = null;
  }
  if (request.packageId !== undefined) {
    next.packageId = request.packageId;
    if (request.packageId !== null) next.serviceId = null;
  }
  const serviceChanged = next.serviceId !== current.serviceId;
  const packageChanged = next.packageId !== current.packageId;
  let target: CatalogLink | null = null;
  if (serviceChanged && next.serviceId !== null) {
    target = { kind: 'SERVICE', id: next.serviceId };
  } else if (packageChanged && next.packageId !== null) {
    target = { kind: 'PACKAGE', id: next.packageId };
  }
  return { next, changed: serviceChanged || packageChanged, target };
}

/**
 * Setting, changing or clearing the link needs CATALOG view, a second check
 * inside the service; sending the stored value is not a change.
 */
export function assertCanChangeLink(
  changed: boolean,
  canViewCatalog: boolean,
): void {
  if (changed && !canViewCatalog) throw new ForbiddenException(MSG_NO_CATALOG);
}

/** The link as the audit log and History keep it: kind and id, never the name. */
export function linkValue(link: DealLink): string | null {
  if (link.serviceId !== null) return `SERVICE:${link.serviceId}`;
  if (link.packageId !== null) return `PACKAGE:${link.packageId}`;
  return null;
}
