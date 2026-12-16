import type { UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';

export type LeadNote = {
  id: string;
  body: string;
  author: UserRef;
  createdAt: string;
  editedAt: string | null;
  actions: { edit: boolean; delete: boolean };
};
