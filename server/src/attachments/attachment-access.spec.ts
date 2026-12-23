import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  attachmentActions,
  mayDeleteFile,
  mayRename,
} from './attachment-access';

function entry(flags: Partial<PermissionEntry> = {}): PermissionEntry {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope: 'COMPANY',
    ...flags,
  };
}

function userWith(
  grants: Partial<Record<PermissionModule, Partial<PermissionEntry>>>,
): AuthUser {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      entry(grants[module]),
    ]),
  ) as AuthUser['permissions'];
  return {
    id: 'me',
    companyId: 'company-1',
    permissions,
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
  } as unknown as AuthUser;
}

const editor = userWith({ DEALS: { view: true, edit: true } });
const admin = userWith({ DEALS: { view: true, edit: true, delete: true } });
const viewer = userWith({ DEALS: { view: true } });

describe('attachmentActions (plan 16, 5.3)', () => {
  it('lets the uploader rename but never delete their own file', () => {
    expect(attachmentActions(editor, 'DEALS', 'me', false)).toEqual({
      rename: true,
      delete: false,
    });
    expect(mayRename(editor, 'DEALS', 'me')).toBe(true);
    expect(mayDeleteFile(editor, 'DEALS')).toBe(false);
  });

  it('gives another person with Edit but no Delete nothing on the file', () => {
    expect(attachmentActions(editor, 'DEALS', 'other', false)).toEqual({
      rename: false,
      delete: false,
    });
  });

  it('gives a holder of Delete and Edit rename and delete on any file', () => {
    expect(attachmentActions(admin, 'DEALS', 'other', false)).toEqual({
      rename: true,
      delete: true,
    });
    expect(attachmentActions(admin, 'DEALS', 'me', false)).toEqual({
      rename: true,
      delete: true,
    });
  });

  it('allows nothing on an archived record or a converted lead', () => {
    expect(attachmentActions(admin, 'DEALS', 'me', true)).toEqual({
      rename: false,
      delete: false,
    });
  });

  it('allows nothing without Edit on the home, even with Delete', () => {
    const deleteOnly = userWith({
      DEALS: { view: true, delete: true },
    });
    expect(attachmentActions(deleteOnly, 'DEALS', 'me', false)).toEqual({
      rename: false,
      delete: false,
    });
    expect(attachmentActions(viewer, 'DEALS', 'me', false)).toEqual({
      rename: false,
      delete: false,
    });
  });

  it('asks the module of the home, not another', () => {
    const leadsAdmin = userWith({
      LEADS: { view: true, edit: true, delete: true },
    });
    expect(attachmentActions(leadsAdmin, 'LEADS', 'x', false).delete).toBe(
      true,
    );
    expect(attachmentActions(leadsAdmin, 'ACCOUNTS', 'x', false)).toEqual({
      rename: false,
      delete: false,
    });
  });
});

describe('files on service work (plan 24, Part B)', () => {
  const staff = userWith({
    CLIENT_SERVICES: { view: true, edit: true, delete: false },
  });

  it('follows CLIENT_SERVICES, not another module', () => {
    expect(attachmentActions(staff, 'SERVICE_CYCLES', 'me', false)).toEqual({
      rename: true,
      delete: false,
    });
    expect(attachmentActions(staff, 'SERVICE_CYCLES', 'other', false)).toEqual({
      rename: false,
      delete: false,
    });
    const dealsOnly = userWith({
      DEALS: { view: true, edit: true, delete: true },
    });
    expect(attachmentActions(dealsOnly, 'SERVICE_CYCLES', 'me', false)).toEqual(
      { rename: false, delete: false },
    );
  });

  it('lets only a holder of Delete remove a file', () => {
    const lead = userWith({
      CLIENT_SERVICES: { view: true, edit: true, delete: true },
    });
    expect(mayDeleteFile(staff, 'SERVICE_CYCLES')).toBe(false);
    expect(mayDeleteFile(lead, 'SERVICE_CYCLES')).toBe(true);
    expect(mayRename(lead, 'SERVICE_CYCLES', 'someone-else')).toBe(true);
  });
});
