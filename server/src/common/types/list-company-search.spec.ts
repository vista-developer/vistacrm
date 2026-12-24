import { PermissionModule } from '../../generated/prisma/client';
import { ProformasService } from '../../proformas/proformas.service';
import { QuotationsService } from '../../quotations/quotations.service';
import type { AuthUser } from './auth-user';

type Clause = { deal: { account: { is: Record<string, unknown> } } };
type Helper = (user: AuthUser, search: string) => Clause[];

function userWith(view: boolean, scope: 'OWN' | 'COMPANY'): AuthUser {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      { view: module === 'ACCOUNTS' ? view : true, scope },
    ]),
  );
  return {
    id: 'u1',
    companyId: 'c1',
    isSuperAdmin: false,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    permissions,
    teamScopeUserIds: ['u1'],
  } as unknown as AuthUser;
}

describe.each([
  ['quotations', QuotationsService.prototype],
  ['proformas', ProformasService.prototype],
])('%s list: company name in the text search', (_name, proto) => {
  const helper = (
    proto as unknown as { visibleCompanyNameClause: Helper }
  ).visibleCompanyNameClause.bind(proto);

  it('does not match company names without ACCOUNTS view', () => {
    expect(helper(userWith(false, 'COMPANY'), 'acme')).toEqual([]);
  });

  it('matches only companies inside the reader\u2019s accounts scope', () => {
    const [clause] = helper(userWith(true, 'OWN'), 'acme');
    expect(clause?.deal.account.is).toMatchObject({
      ownerId: 'u1',
      name: { contains: 'acme', mode: 'insensitive' },
    });
  });

  it('matches every company at Company scope', () => {
    const [clause] = helper(userWith(true, 'COMPANY'), 'acme');
    expect(clause?.deal.account.is).toEqual({
      name: { contains: 'acme', mode: 'insensitive' },
    });
  });
});
