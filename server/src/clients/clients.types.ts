/** Mirrored in client/src/types/index.ts (plan 21, 4.4). */
import type { BillingInterval } from '../generated/prisma/client';
import type { ClientStatus } from './client-status';

export type { ClientStatus };
export type { Paginated } from '../common/types/paginated';

export type ClientListItem = {
  id: string;
  name: string;
  status: ClientStatus;
  owner: { id: string; name: string };
  billing: {
    billingInterval: BillingInterval;
    amount: string;
    currency: string;
    more: number;
  } | null;
  startDate: string | null;
  createdAt: string;
};

export type ClientDetail = {
  id: string;
  name: string;
  status: ClientStatus;
  owner: { id: string; name: string };
  trn: string | null;
  tradeLicenseNumber: string | null;
  phone: string | null;
  website: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  primaryContact: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  } | null;
  billingContacts: { id: string; name: string; email: string | null }[];
  canViewEngagements: boolean;
};

/** What the dashboard reads of the clients list (plan 26). */
export type ClientDashboardCounts = {
  /** `status=ACTIVE`. */
  active: number;
  /** `status=SETTING_UP`. */
  settingUp: number;
};
