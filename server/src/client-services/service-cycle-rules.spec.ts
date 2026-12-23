import {
  addMonthsClamped,
  defaultFirstPeriodStart,
  dueDateOf,
  dueRange,
  endDateProblem,
  isOpenStatus,
  isOverdue,
  endedByDate,
  isTouched,
  latestStartedPeriod,
  movePatch,
  moveProblem,
  periodContaining,
  periodLabel,
  periodsBefore,
  planWork,
  resumeAnchor,
  type WorkPlanInput,
} from './service-cycle-rules';

const base: WorkPlanInput = {
  status: 'ACTIVE',
  assigned: true,
  frequency: 'MONTHLY',
  nextPeriodStart: '2027-01-01',
  latestSequence: 0,
  endDate: null,
  today: '2027-01-10',
  leadDays: 30,
  cap: 24,
  dueMonthsAfter: 0,
  dueDaysAfter: 15,
};

describe('first period and due dates', () => {
  it('starts recurring work on the 1st and one-time work on the start date', () => {
    expect(defaultFirstPeriodStart('2027-01-15', 'MONTHLY')).toBe('2027-01-01');
    expect(defaultFirstPeriodStart('2027-01-15', 'ONE_TIME')).toBe(
      '2027-01-15',
    );
  });

  it('is due on the last day with a 0 and 0 rule', () => {
    expect(dueDateOf('2027-03-31', 0, 0)).toBe('2027-03-31');
  });

  it('adds days to the period end', () => {
    expect(dueDateOf('2027-03-31', 0, 28)).toBe('2027-04-28');
  });

  it('clamps months to a short month', () => {
    expect(dueDateOf('2027-12-31', 9, 0)).toBe('2028-09-30');
    expect(addMonthsClamped('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('counts one-time work from its start', () => {
    expect(dueDateOf('2027-01-05', 0, 14)).toBe('2027-01-19');
  });
});

describe('planWork', () => {
  it('makes this month and next month inside the 30 day window', () => {
    const plan = planWork(base);
    expect(plan.planned.map((p) => p.periodStart)).toEqual([
      '2027-01-01',
      '2027-02-01',
    ]);
    expect(plan.planned[0]).toMatchObject({
      sequence: 1,
      periodEnd: '2027-01-31',
      dueDate: '2027-02-15',
    });
    expect(plan.nextPeriodStart).toBe('2027-03-01');
    expect(plan.ended).toBe(false);
  });

  it('makes missed periods too and continues the sequence', () => {
    const plan = planWork({
      ...base,
      nextPeriodStart: '2026-11-01',
      latestSequence: 4,
    });
    expect(plan.planned.map((p) => p.sequence)).toEqual([5, 6, 7, 8]);
  });

  it('stops at the cap', () => {
    const plan = planWork({
      ...base,
      nextPeriodStart: '2020-01-01',
      cap: 3,
    });
    expect(plan.planned).toHaveLength(3);
    expect(plan.nextPeriodStart).toBe('2020-04-01');
  });

  it('makes nothing without an assignee, or unless ACTIVE', () => {
    expect(planWork({ ...base, assigned: false }).planned).toHaveLength(0);
    for (const status of ['WAITING', 'PAUSED', 'ENDED'] as const) {
      expect(planWork({ ...base, status }).planned).toHaveLength(0);
    }
  });

  it('stops at the end date and ends the service once it is past', () => {
    const plan = planWork({
      ...base,
      endDate: '2027-01-31',
      today: '2027-03-05',
    });
    expect(plan.planned.map((p) => p.periodStart)).toEqual(['2027-01-01']);
    expect(plan.ended).toBe(true);
  });

  it('keeps a service with a future end date active', () => {
    const plan = planWork({ ...base, endDate: '2027-01-31' });
    expect(plan.planned).toHaveLength(1);
    expect(plan.ended).toBe(false);
  });

  it('makes one piece of one-time work and nothing is next', () => {
    const plan = planWork({
      ...base,
      frequency: 'ONE_TIME',
      nextPeriodStart: '2027-01-05',
      dueDaysAfter: 14,
    });
    expect(plan.planned).toEqual([
      {
        sequence: 1,
        periodStart: '2027-01-05',
        periodEnd: null,
        dueDate: '2027-01-19',
      },
    ]);
    expect(plan.nextPeriodStart).toBeNull();
  });

  it('makes a quarter with its due rule', () => {
    const plan = planWork({
      ...base,
      frequency: 'QUARTERLY',
      nextPeriodStart: '2027-01-01',
      dueDaysAfter: 28,
    });
    expect(plan.planned[0]).toMatchObject({
      periodEnd: '2027-03-31',
      dueDate: '2027-04-28',
    });
  });
});

describe('periodContaining', () => {
  it('finds the period that holds the date', () => {
    expect(periodContaining('2027-01-01', 'MONTHLY', '2027-04-17')).toBe(
      '2027-04-01',
    );
    expect(periodContaining('2027-01-01', 'QUARTERLY', '2027-05-01')).toBe(
      '2027-04-01',
    );
  });

  it('gives the anchor for an earlier date', () => {
    expect(periodContaining('2027-03-01', 'MONTHLY', '2027-01-01')).toBe(
      '2027-03-01',
    );
  });
});

describe('isTouched', () => {
  const clean = {
    status: 'NOT_STARTED' as const,
    note: null,
    referenceNumber: null,
    dueSetByHand: false,
    hasFiles: false,
    hasDocumentRequests: false,
  };
  it('is false for work nobody has used', () => {
    expect(isTouched(clean)).toBe(false);
  });
  it.each([
    { status: 'IN_PROGRESS' as const },
    { note: 'x' },
    { referenceNumber: 'r' },
    { dueSetByHand: true },
    { hasFiles: true },
    { hasDocumentRequests: true },
  ])('is true after %j', (change) => {
    expect(isTouched({ ...clean, ...change })).toBe(true);
  });
});

describe('moves', () => {
  const current = { status: 'IN_PROGRESS' as const, referenceNumber: null };
  const today = '2027-02-10';

  it('refuses the status it already has', () => {
    expect(moveProblem(current, { status: 'IN_PROGRESS' }, today)).toEqual({
      kind: 'CONFLICT',
      message: 'Already In progress',
    });
  });

  it('allows any open status to any other', () => {
    expect(moveProblem(current, { status: 'NOT_STARTED' }, today)).toBeNull();
    expect(moveProblem(current, { status: 'IN_REVIEW' }, today)).toBeNull();
  });

  it('needs a reason for Skipped and refuses Done fields there', () => {
    expect(moveProblem(current, { status: 'SKIPPED' }, today)).toMatchObject({
      field: 'skipReason',
    });
    expect(
      moveProblem(current, { status: 'SKIPPED', skipReason: '  ' }, today),
    ).toMatchObject({ field: 'skipReason' });
    expect(
      moveProblem(
        current,
        {
          status: 'SKIPPED',
          skipReason: 'No VAT this year',
          referenceNumber: 'x',
        },
        today,
      ),
    ).toMatchObject({ field: 'referenceNumber' });
  });

  it('refuses a date after today and Done fields on other moves', () => {
    expect(
      moveProblem(
        current,
        { status: 'DONE', completedOn: '2027-02-11' },
        today,
      ),
    ).toMatchObject({
      field: 'completedOn',
      message: 'Enter a date up to today',
    });
    expect(
      moveProblem(
        current,
        { status: 'IN_REVIEW', referenceNumber: 'x' },
        today,
      ),
    ).toMatchObject({ field: 'referenceNumber', message: 'Only for Done' });
    expect(
      moveProblem(
        current,
        { status: 'IN_REVIEW', completedOn: '2027-02-01' },
        today,
      ),
    ).toMatchObject({ field: 'completedOn' });
  });

  it('writes Done with today by default and keeps the reference', () => {
    expect(
      movePatch(
        { status: 'IN_REVIEW', referenceNumber: 'R1' },
        { status: 'DONE' },
        today,
      ),
    ).toEqual({
      status: 'DONE',
      completedOn: today,
      completedByActor: true,
      skipReason: null,
      referenceNumber: 'R1',
    });
  });

  it('reopening clears the date and reason and keeps the reference', () => {
    expect(
      movePatch(
        { status: 'DONE', referenceNumber: 'R1' },
        { status: 'IN_REVIEW' },
        today,
      ),
    ).toEqual({
      status: 'IN_REVIEW',
      completedOn: null,
      completedByActor: false,
      skipReason: null,
      referenceNumber: 'R1',
    });
  });

  it('knows open statuses and overdue work', () => {
    expect(isOpenStatus('IN_REVIEW')).toBe(true);
    expect(isOpenStatus('DONE')).toBe(false);
    expect(isOverdue('IN_PROGRESS', '2027-02-09', today)).toBe(true);
    expect(isOverdue('DONE', '2027-02-09', today)).toBe(false);
    expect(isOverdue('NOT_STARTED', today, today)).toBe(false);
  });
});

describe('filters, end and resume', () => {
  it('works out due ranges against today', () => {
    expect(dueRange('OVERDUE', '2027-02-10')).toEqual({ lt: '2027-02-10' });
    expect(dueRange('NEXT_7_DAYS', '2027-02-10')).toEqual({
      gte: '2027-02-10',
      lte: '2027-02-17',
    });
    expect(dueRange('LATER', '2027-02-10')).toEqual({ gt: '2027-03-12' });
  });

  it('checks the end date range', () => {
    expect(
      endDateProblem('2027-02-01', '2027-01-01', '2027-02-10', 365),
    ).toBeNull();
    expect(
      endDateProblem('2026-12-31', '2027-01-01', '2027-02-10', 365),
    ).not.toBeNull();
    expect(
      endDateProblem('2028-03-01', '2027-01-01', '2027-02-10', 365),
    ).not.toBeNull();
  });

  it('finds where a resumed service continues from', () => {
    expect(
      resumeAnchor({
        nextPeriodStart: '2027-05-01',
        latestPeriodEnd: null,
        startDate: '2027-01-01',
      }),
    ).toBe('2027-05-01');
    expect(
      resumeAnchor({
        nextPeriodStart: null,
        latestPeriodEnd: '2027-03-31',
        startDate: '2027-01-01',
      }),
    ).toBe('2027-04-01');
    expect(
      resumeAnchor({
        nextPeriodStart: null,
        latestPeriodEnd: null,
        startDate: '2027-01-01',
      }),
    ).toBe('2027-01-01');
  });

  it('words periods', () => {
    expect(periodLabel('2027-01-01', '2027-01-31')).toBe('Jan 2027');
    expect(periodLabel('2027-01-01', '2027-03-31')).toBe('Jan\u2013Mar 2027');
    expect(periodLabel('2027-01-01', '2027-12-31')).toBe('2027');
    expect(periodLabel('2027-02-01', '2028-01-31')).toBe(
      'Feb 2027\u2013Jan 2028',
    );
    expect(periodLabel('2027-01-05', null)).toBe('One-time');
  });
});

describe('latestStartedPeriod', () => {
  it('is null without started work', () => {
    expect(latestStartedPeriod([])).toBeNull();
  });

  it('takes the last day of the period that ends last', () => {
    expect(
      latestStartedPeriod([
        { periodStart: '2026-12-01', periodEnd: '2027-02-28' },
        { periodStart: '2026-09-01', periodEnd: '2026-11-30' },
      ]),
    ).toMatchObject({ until: '2027-02-28', periodStart: '2026-12-01' });
  });

  it('uses the first day for one-time work', () => {
    expect(
      latestStartedPeriod([{ periodStart: '2027-01-05', periodEnd: null }])
        ?.until,
    ).toBe('2027-01-05');
  });
});

describe('periodsBefore', () => {
  const input = {
    frequency: 'MONTHLY' as const,
    nextPeriodStart: '2027-04-01',
    latestSequence: 3,
    applyFrom: '2027-06-15',
    endDate: null,
    dueMonthsAfter: 0,
    dueDaysAfter: 15,
    cap: 120,
  };

  it('makes periods that end before the new start, not the one that holds it', () => {
    const made = periodsBefore(input);
    expect(made.map((work) => work.periodStart)).toEqual([
      '2027-04-01',
      '2027-05-01',
    ]);
    expect(made[0]).toMatchObject({ sequence: 4, dueDate: '2027-05-15' });
  });

  it('makes nothing when the new start is not after the next period', () => {
    expect(periodsBefore({ ...input, applyFrom: '2027-04-20' })).toEqual([]);
    expect(periodsBefore({ ...input, nextPeriodStart: null })).toEqual([]);
  });

  it('stops at the end date and the cap', () => {
    expect(
      periodsBefore({
        ...input,
        applyFrom: '2028-01-01',
        endDate: '2027-05-31',
      }),
    ).toHaveLength(2);
    expect(
      periodsBefore({ ...input, applyFrom: '2028-01-01', cap: 3 }),
    ).toHaveLength(3);
  });
});

describe('endedByDate', () => {
  it('ends live services whose end date has passed, assigned or not', () => {
    expect(endedByDate('ACTIVE', '2027-01-31', '2027-02-01')).toBe(true);
    expect(endedByDate('PAUSED', '2027-01-31', '2027-02-01')).toBe(true);
    expect(endedByDate('ACTIVE', '2027-02-01', '2027-02-01')).toBe(false);
    expect(endedByDate('WAITING', '2027-01-31', '2027-02-01')).toBe(false);
    expect(endedByDate('ENDED', '2027-01-31', '2027-02-01')).toBe(false);
    expect(endedByDate('ACTIVE', null, '2027-02-01')).toBe(false);
  });
});
