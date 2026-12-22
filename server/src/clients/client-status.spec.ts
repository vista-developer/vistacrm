import { clientStatus } from './client-status';

describe('clientStatus', () => {
  it('shows a prospect with a setup as setting up', () => {
    expect(clientStatus('PROSPECT', 1)).toBe('SETTING_UP');
  });

  it('is not a client for a prospect with no setup', () => {
    expect(clientStatus('PROSPECT', 0)).toBeNull();
  });

  it.each(['ACTIVE', 'PAUSED', 'CHURNED'] as const)(
    'passes %s through',
    (status) => {
      expect(clientStatus(status, 0)).toBe(status);
      expect(clientStatus(status, 2)).toBe(status);
    },
  );
});
