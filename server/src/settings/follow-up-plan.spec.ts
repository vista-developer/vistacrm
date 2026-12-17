import {
  DEFAULT_FOLLOW_UP_PLAN,
  copyOfPlanSetting,
  parseFollowUpPlanSetting,
} from './follow-up-plan';

function valid(): Record<string, unknown> {
  return {
    enabled: true,
    startStatuses: ['ATC'],
    daysOff: [7, 6],
    steps: [
      { day: 3, type: 'WHATSAPP', title: 'Third' },
      { day: 1, type: 'CALL', title: 'First' },
    ],
  };
}

describe('the follow-up plan setting', () => {
  it('has a default of five calls, both statuses, Saturday and Sunday off', () => {
    expect(DEFAULT_FOLLOW_UP_PLAN.enabled).toBe(true);
    expect(DEFAULT_FOLLOW_UP_PLAN.startStatuses).toEqual(['ATC', 'CONTACTED']);
    expect(DEFAULT_FOLLOW_UP_PLAN.daysOff).toEqual([6, 7]);
    expect(DEFAULT_FOLLOW_UP_PLAN.steps.map((step) => step.day)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(DEFAULT_FOLLOW_UP_PLAN.steps[1]).toEqual({
      day: 2,
      type: 'CALL',
      title: 'Follow-up day 2',
    });
  });

  it('the default parses as itself, and a copy is independent', () => {
    expect(parseFollowUpPlanSetting(DEFAULT_FOLLOW_UP_PLAN)).toEqual(
      DEFAULT_FOLLOW_UP_PLAN,
    );
    const copy = copyOfPlanSetting(DEFAULT_FOLLOW_UP_PLAN);
    copy.steps.pop();
    copy.daysOff.pop();
    expect(DEFAULT_FOLLOW_UP_PLAN.steps).toHaveLength(5);
    expect(DEFAULT_FOLLOW_UP_PLAN.daysOff).toEqual([6, 7]);
  });

  it('keeps steps in day order and days off ascending', () => {
    const parsed = parseFollowUpPlanSetting(valid());
    expect(parsed?.steps.map((step) => step.day)).toEqual([1, 3]);
    expect(parsed?.daysOff).toEqual([6, 7]);
  });

  it('allows no days off, no start status and a plan that is off', () => {
    expect(
      parseFollowUpPlanSetting({
        ...valid(),
        enabled: false,
        startStatuses: [],
        daysOff: [],
      }),
    ).toMatchObject({ enabled: false, startStatuses: [], daysOff: [] });
  });

  it.each([
    ['not an object', 'x'],
    ['an array', []],
    ['null', null],
    ['enabled not a boolean', { ...valid(), enabled: 'yes' }],
    ['an unknown start status', { ...valid(), startStatuses: ['NEW'] }],
    ['a repeated start status', { ...valid(), startStatuses: ['ATC', 'ATC'] }],
    ['a repeated day off', { ...valid(), daysOff: [6, 6] }],
    ['a weekday out of range', { ...valid(), daysOff: [8] }],
    ['a weekday that is not whole', { ...valid(), daysOff: [6.5] }],
    ['all seven days off', { ...valid(), daysOff: [1, 2, 3, 4, 5, 6, 7] }],
    ['no steps', { ...valid(), steps: [] }],
    [
      'a repeated step day',
      {
        ...valid(),
        steps: [
          { day: 1, type: 'CALL', title: 'A' },
          { day: 1, type: 'CALL', title: 'B' },
        ],
      },
    ],
    [
      'a step day of 0',
      { ...valid(), steps: [{ day: 0, type: 'CALL', title: 'A' }] },
    ],
    [
      'a step day over 90',
      { ...valid(), steps: [{ day: 91, type: 'CALL', title: 'A' }] },
    ],
    [
      'an unknown step type',
      { ...valid(), steps: [{ day: 1, type: 'SMS', title: 'A' }] },
    ],
    [
      'a blank step title',
      { ...valid(), steps: [{ day: 1, type: 'CALL', title: '  ' }] },
    ],
    [
      'a title over 200 characters',
      {
        ...valid(),
        steps: [{ day: 1, type: 'CALL', title: 'x'.repeat(201) }],
      },
    ],
    [
      'a missing field',
      { enabled: true, startStatuses: [], steps: valid().steps },
    ],
  ])('refuses %s', (_name, value) => {
    expect(parseFollowUpPlanSetting(value)).toBeNull();
  });

  it('refuses more than 15 steps and accepts 15', () => {
    const steps = (count: number): unknown[] =>
      Array.from({ length: count }, (_, index) => ({
        day: index + 1,
        type: 'CALL',
        title: `Step ${index + 1}`,
      }));
    expect(
      parseFollowUpPlanSetting({ ...valid(), steps: steps(15) }),
    ).not.toBeNull();
    expect(
      parseFollowUpPlanSetting({ ...valid(), steps: steps(16) }),
    ).toBeNull();
  });
});
