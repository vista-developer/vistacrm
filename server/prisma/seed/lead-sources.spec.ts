import { LEAD_SOURCE_SEEDS, planLeadSources } from './lead-sources';

describe('planLeadSources', () => {
  it('inserts the whole list when the company has none', () => {
    const plan = planLeadSources([]);
    expect(plan.create).toHaveLength(12);
    expect(plan.create[7]).toMatchObject({
      name: 'Meta Ads',
      systemKey: 'META_LEAD_ADS',
      position: 7,
    });
    expect(plan.attachKey).toEqual([]);
    expect(LEAD_SOURCE_SEEDS).toHaveLength(12);
  });

  it('inserts nothing when the key exists, even if sources were deleted', () => {
    const plan = planLeadSources([
      {
        id: 'a',
        normalizedName: 'renamed',
        position: 3,
        systemKey: 'META_LEAD_ADS',
      },
    ]);
    expect(plan).toEqual({ create: [], attachKey: [] });
  });

  it('attaches a missing key to the row with the same normalized name', () => {
    const plan = planLeadSources([
      { id: 'a', normalizedName: 'meta ads', position: 0, systemKey: null },
    ]);
    expect(plan.create).toEqual([]);
    expect(plan.attachKey).toEqual([{ id: 'a', systemKey: 'META_LEAD_ADS' }]);
  });

  it('adds the built-in last when nothing matches', () => {
    const plan = planLeadSources([
      { id: 'a', normalizedName: 'website', position: 4, systemKey: null },
    ]);
    expect(plan.create).toEqual([
      expect.objectContaining({ name: 'Meta Ads', position: 5 }),
    ]);
  });
});
