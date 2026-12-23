/**
 * The records a file can be added to: the four record types of plan 16 and, from
 * plan 24 Part B, a piece of service work. Pure. Activities share the four
 * record types through `record-links` and have no link to service work, so the
 * fifth home lives here and not there.
 */
import {
  homeOf,
  moduleOf,
  ownWhere,
  type LinkedWhere,
  type RecordLinks,
} from '../common/authorization/record-links';
import type { ReassignEntity } from '../common/constants';
import { PermissionModule } from '../generated/prisma/client';

export const SERVICE_CYCLES_HOME = 'SERVICE_CYCLES' as const;

/** Where a file lives. */
export type AttachmentEntity = ReassignEntity | typeof SERVICE_CYCLES_HOME;

export type FileHome = { entity: AttachmentEntity; id: string };

/** The link columns of a file row, with the service work link. */
export type FileLinks = RecordLinks & { serviceCycleId: string | null };

/** The file-row filter for rows added to this very record. */
export type OwnFileWhere = LinkedWhere & { serviceCycleId?: string | null };

/**
 * The record a file was added to. A work file has no other link; every other
 * file has no work link.
 */
export function fileHomeOf(links: FileLinks): FileHome | null {
  if (links.serviceCycleId !== null) {
    return { entity: SERVICE_CYCLES_HOME, id: links.serviceCycleId };
  }
  return homeOf(links);
}

export function ownFileWhere(
  entity: AttachmentEntity,
  id: string,
): OwnFileWhere {
  switch (entity) {
    case SERVICE_CYCLES_HOME:
      return { serviceCycleId: id };
    case 'LEADS':
    case 'ACCOUNTS':
    case 'CONTACTS':
    case 'DEALS':
      return ownWhere(entity, id);
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** The permission module behind a file's home. */
export function fileModuleOf(entity: AttachmentEntity): PermissionModule {
  switch (entity) {
    case SERVICE_CYCLES_HOME:
      return PermissionModule.CLIENT_SERVICES;
    case 'LEADS':
    case 'ACCOUNTS':
    case 'CONTACTS':
    case 'DEALS':
      return moduleOf(entity);
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}
