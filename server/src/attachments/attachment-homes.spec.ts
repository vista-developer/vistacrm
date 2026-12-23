import { PermissionModule } from '../generated/prisma/client';
import {
  fileHomeOf,
  fileModuleOf,
  ownFileWhere,
  SERVICE_CYCLES_HOME,
} from './attachment-homes';

const none = {
  leadId: null,
  accountId: null,
  contactId: null,
  dealId: null,
  serviceCycleId: null,
};

describe('fileHomeOf', () => {
  it('finds the work a file was added to', () => {
    expect(fileHomeOf({ ...none, serviceCycleId: 'w1' })).toEqual({
      entity: SERVICE_CYCLES_HOME,
      id: 'w1',
    });
  });

  it('keeps the four record homes as they were', () => {
    expect(fileHomeOf({ ...none, dealId: 'd1' })).toEqual({
      entity: 'DEALS',
      id: 'd1',
    });
    expect(fileHomeOf({ ...none, leadId: 'l1', accountId: 'a1' })).toEqual({
      entity: 'LEADS',
      id: 'l1',
    });
  });

  it('has no home for a row with no link', () => {
    expect(fileHomeOf(none)).toBeNull();
  });
});

describe('ownFileWhere and fileModuleOf', () => {
  it('matches only rows linked to the work itself', () => {
    expect(ownFileWhere(SERVICE_CYCLES_HOME, 'w1')).toEqual({
      serviceCycleId: 'w1',
    });
  });

  it('keeps the record filters', () => {
    expect(ownFileWhere('DEALS', 'd1')).toEqual({ dealId: 'd1' });
    expect(ownFileWhere('ACCOUNTS', 'a1')).toEqual({
      leadId: null,
      accountId: 'a1',
    });
  });

  it('asks CLIENT_SERVICES for work', () => {
    expect(fileModuleOf(SERVICE_CYCLES_HOME)).toBe(
      PermissionModule.CLIENT_SERVICES,
    );
    expect(fileModuleOf('LEADS')).toBe(PermissionModule.LEADS);
  });
});
