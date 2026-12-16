import { PIPELINE_STAGE_SEEDS } from './pipeline';

describe('PIPELINE_STAGE_SEEDS', () => {
  const count = (type: string) =>
    PIPELINE_STAGE_SEEDS.filter((s) => s.type === type).length;

  it('has exactly one Won, one Lost and one Awaiting Payment', () => {
    expect(count('WON')).toBe(1);
    expect(count('LOST')).toBe(1);
    expect(
      PIPELINE_STAGE_SEEDS.filter((s) => s.systemKey === 'AWAITING_PAYMENT'),
    ).toHaveLength(1);
  });

  it('starts with a movable stage and ends with Won then Lost', () => {
    const first = PIPELINE_STAGE_SEEDS[0];
    expect(first.type).toBe('OPEN');
    expect(first.systemKey).toBeNull();
    expect(PIPELINE_STAGE_SEEDS.slice(-2).map((s) => s.type)).toEqual([
      'WON',
      'LOST',
    ]);
  });

  it('has valid probabilities and unique names', () => {
    for (const s of PIPELINE_STAGE_SEEDS) {
      expect(Number.isInteger(s.probability)).toBe(true);
      expect(s.probability).toBeGreaterThanOrEqual(0);
      expect(s.probability).toBeLessThanOrEqual(100);
      if (s.type === 'WON') expect(s.probability).toBe(100);
      if (s.type === 'LOST') expect(s.probability).toBe(0);
      if (s.systemKey) expect(s.type).toBe('OPEN');
    }
    const names = PIPELINE_STAGE_SEEDS.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
});
