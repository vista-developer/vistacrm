jest.mock('../users/users.service', () => ({ UsersService: class {} }));
jest.mock('../leads/leads.service', () => ({ LeadsService: class {} }));
import { backoffMs } from './meta-intake.service';

describe('backoffMs', () => {
  it('doubles from one minute and stops at one hour', () => {
    expect(backoffMs(1)).toBe(60_000);
    expect(backoffMs(2)).toBe(120_000);
    expect(backoffMs(3)).toBe(240_000);
    expect(backoffMs(20)).toBe(60 * 60_000);
  });

  it('treats zero attempts like the first', () => {
    expect(backoffMs(0)).toBe(60_000);
  });
});
