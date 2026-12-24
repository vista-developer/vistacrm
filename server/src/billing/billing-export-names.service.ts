import { Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import type { BillingFilterLookups } from './billing-export.columns';

/**
 * Names for the About sheet of a billing export (plan 27, B2.5): staff within
 * the reader's Billing scope and companies within the reader's Companies scope.
 * An id outside them reads "1 other", never a name.
 */
@Injectable()
export class BillingExportNames {
  constructor(
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
  ) {}

  lookups(user: AuthUser): BillingFilterLookups {
    return {
      users: (ids) =>
        this.users.namesByIds(user, PermissionModule.BILLING, ids),
      accounts: (ids) => this.accounts.namesByIds(user, ids),
    };
  }
}
