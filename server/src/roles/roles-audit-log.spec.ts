import { BadRequestException } from '@nestjs/common';
import { PermissionModule, PermissionScope } from '../generated/prisma/client';
import { RolesService } from './roles.service';
import type { RolePermissionDto } from './dto/role-permission.dto';

jest.mock('../audit/audit.service', () => ({ AuditService: class {} }));

function entry(over: Partial<RolePermissionDto>): RolePermissionDto {
  return {
    module: PermissionModule.AUDIT_LOG,
    scope: PermissionScope.COMPANY,
    view: true,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    ...over,
  };
}

function check(permissions: RolePermissionDto[]): void {
  const service = new RolesService({} as never, {} as never);
  (
    service as unknown as {
      assertViewRule: (p: RolePermissionDto[]) => void;
    }
  ).assertViewRule(permissions);
}

describe('roles and the audit log right', () => {
  it('accepts View at Company scope, or nothing at all', () => {
    expect(() => check([entry({})])).not.toThrow();
    expect(() => check([entry({ view: false })])).not.toThrow();
  });

  it.each([
    ['scope', { scope: PermissionScope.OWN }],
    ['export', { export: true }],
    ['edit', { edit: true }],
    ['configure', { configure: true }],
  ])('refuses %s with a plain message', (_name, over) => {
    expect(() => check([entry(over)])).toThrow(BadRequestException);
    expect(() => check([entry(over)])).toThrow(
      'The audit log can only be viewed, by the whole company',
    );
  });
});
