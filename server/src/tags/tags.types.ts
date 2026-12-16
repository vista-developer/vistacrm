import type { TagRef } from './tag-color';

export type { TagColor } from '../common/constants';
export type { TagRef };
export type TagOption = TagRef;

export type ManagedTag = TagRef & {
  /** Records the caller can see, archived ones included. Null: no view permission on that module. */
  usage: {
    companies: number | null;
    contacts: number | null;
    leads: number | null;
    deals: number | null;
  };
  /** False unless the caller can view every company, contact, lead and deal. */
  actions: { merge: boolean; delete: boolean };
};
