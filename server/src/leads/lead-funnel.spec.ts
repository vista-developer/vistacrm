import { funnelCounts } from './lead-funnel';

describe('funnelCounts', () => {
  it('puts each status in the right steps', () => {
    const { funnel } = funnelCounts(
      {
        NEW: 4,
        ATC: 3,
        CONTACTED: 5,
        QUALIFIED: 2,
        UNQUALIFIED: 6,
        JUNK: 1,
        CONVERTED: 7,
      },
      null,
    );
    expect(funnel).toEqual({
      added: 28,
      // CONTACTED + QUALIFIED + UNQUALIFIED + CONVERTED
      contacted: 5 + 2 + 6 + 7,
      // QUALIFIED + CONVERTED
      qualified: 2 + 7,
      converted: 7,
      won: null,
    });
  });

  it('counts junk and attempted-to-contact leads in Added only', () => {
    const { funnel, alsoCounted } = funnelCounts({ JUNK: 2, ATC: 1 }, 0);
    expect(funnel).toEqual({
      added: 3,
      contacted: 0,
      qualified: 0,
      converted: 0,
      won: 0,
    });
    expect(alsoCounted).toEqual({
      stillNew: 0,
      attempted: 1,
      unqualified: 0,
      junk: 2,
    });
  });

  it('lists the leads that are not in the steps', () => {
    expect(
      funnelCounts({ NEW: 4, ATC: 2, UNQUALIFIED: 3, JUNK: 1 }, null)
        .alsoCounted,
    ).toEqual({ stillNew: 4, attempted: 2, unqualified: 3, junk: 1 });
  });

  it('passes the won count through and keeps null as null (no Deals view)', () => {
    expect(funnelCounts({ CONVERTED: 3 }, 2).funnel.won).toBe(2);
    expect(funnelCounts({ CONVERTED: 3 }, null).funnel.won).toBeNull();
  });

  it('is all zeros for an empty cohort', () => {
    expect(funnelCounts({}, 0).funnel).toEqual({
      added: 0,
      contacted: 0,
      qualified: 0,
      converted: 0,
      won: 0,
    });
  });
});
