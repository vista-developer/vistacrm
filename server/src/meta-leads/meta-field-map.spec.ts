import {
  applyFieldMap,
  completeFieldMap,
  cutRequirement,
  defaultFieldMap,
  fieldMapProblem,
  isTestLead,
  mergeFieldMap,
  wordsOfKey,
  type MetaQuestion,
} from './meta-field-map';

const q = (key: string, type: string, label = key): MetaQuestion => ({
  key,
  label,
  type,
});

describe('defaultFieldMap', () => {
  it('maps contact types and sends everything else to What they need', () => {
    expect(
      defaultFieldMap([
        q('full_name', 'FULL_NAME'),
        q('email', 'EMAIL'),
        q('phone_number', 'PHONE'),
        q('company_name', 'COMPANY_NAME'),
        q('job_title', 'JOB_TITLE'),
        q('what_service', 'CUSTOM'),
        q('city', 'CITY'),
      ]).map((item) => item.target),
    ).toEqual([
      'NAME',
      'EMAIL',
      'PHONE',
      'COMPANY_NAME',
      'JOB_TITLE',
      'REQUIREMENT',
      'REQUIREMENT',
    ]);
  });

  it('sends a second email or phone to What they need', () => {
    expect(
      defaultFieldMap([
        q('a', 'EMAIL'),
        q('b', 'WORK_EMAIL'),
        q('c', 'PHONE'),
        q('d', 'WORK_PHONE_NUMBER'),
      ]).map((item) => item.target),
    ).toEqual(['EMAIL', 'REQUIREMENT', 'PHONE', 'REQUIREMENT']);
  });

  it('keeps the full name when first and last name are also asked', () => {
    expect(
      defaultFieldMap([
        q('a', 'FULL_NAME'),
        q('b', 'FIRST_NAME'),
        q('c', 'LAST_NAME'),
      ]).map((item) => item.target),
    ).toEqual(['NAME', 'REQUIREMENT', 'REQUIREMENT']);
  });
});

describe('mergeFieldMap and completeFieldMap', () => {
  it('keeps staff choices, adds new questions, drops removed ones', () => {
    const merged = mergeFieldMap(
      [q('email', 'EMAIL'), q('new', 'CUSTOM')],
      [
        { key: 'email', target: 'IGNORE' },
        { key: 'gone', target: 'PHONE' },
      ],
    );
    expect(merged).toEqual([
      { key: 'email', target: 'IGNORE' },
      { key: 'new', target: 'REQUIREMENT' },
    ]);
  });

  it('fills questions the client left out without using a target twice', () => {
    const done = completeFieldMap(
      [q('a', 'EMAIL'), q('b', 'EMAIL'), q('c', 'CUSTOM')],
      [{ key: 'b', target: 'EMAIL' }],
    );
    expect(done).toEqual([
      { key: 'a', target: 'REQUIREMENT' },
      { key: 'b', target: 'EMAIL' },
      { key: 'c', target: 'REQUIREMENT' },
    ]);
  });
});

describe('fieldMapProblem', () => {
  it('allows one question per lead field', () => {
    expect(
      fieldMapProblem(
        [
          { key: 'a', target: 'EMAIL' },
          { key: 'b', target: 'EMAIL' },
        ],
        false,
      ),
    ).toBe('Only one question can go to email');
  });

  it('refuses full name together with first or last name', () => {
    expect(
      fieldMapProblem(
        [
          { key: 'a', target: 'NAME' },
          { key: 'b', target: 'FIRST_NAME' },
        ],
        false,
      ),
    ).toBe('Use full name or first and last name, not both');
  });

  it('asks for a name, email or phone only when enabling', () => {
    const map = [{ key: 'a', target: 'REQUIREMENT' as const }];
    expect(fieldMapProblem(map, false)).toBeNull();
    expect(fieldMapProblem(map, true)).toBe(
      'Map at least a name, email or phone',
    );
  });
});

describe('wordsOfKey', () => {
  it('turns a key into words', () => {
    expect(wordsOfKey('what_service_do_you_need')).toBe(
      'What service do you need',
    );
  });
});

describe('applyFieldMap', () => {
  const questions = [
    q('full_name', 'FULL_NAME', 'Full name'),
    q('email', 'EMAIL', 'Email'),
    q('service', 'CUSTOM', 'Which service?'),
    q('budget', 'CUSTOM', 'Budget'),
  ];
  const fieldMap = defaultFieldMap(questions);

  it('fills the lead and writes one line per other question in form order', () => {
    const mapped = applyFieldMap({
      questions,
      fieldMap,
      fallbackName: 'Facebook lead',
      fieldData: [
        { name: 'budget', values: ['Under 5k', 'Over 1k'] },
        { name: 'email', values: ['a@b.co'] },
        { name: 'full_name', values: ['Sara Ali'] },
        { name: 'service', values: ['VAT filing'] },
        { name: 'unknown_key', values: ['x'] },
        { name: 'empty', values: [''] },
      ],
    });
    expect(mapped.name).toBe('Sara Ali');
    expect(mapped.email).toBe('a@b.co');
    expect(mapped.requirement).toBe(
      'Which service?: VAT filing\nBudget: Under 5k, Over 1k\nUnknown key: x',
    );
    expect(mapped.answers).toEqual([]);
  });

  it('joins first and last name and falls back in order', () => {
    const two = [q('f', 'FIRST_NAME'), q('l', 'LAST_NAME'), q('e', 'EMAIL')];
    const map = defaultFieldMap(two);
    const base = {
      questions: two,
      fieldMap: map,
      fallbackName: 'Instagram lead',
    };
    expect(
      applyFieldMap({
        ...base,
        fieldData: [
          { name: 'f', values: ['Sara'] },
          { name: 'l', values: ['Ali'] },
        ],
      }).name,
    ).toBe('Sara Ali');
    expect(
      applyFieldMap({ ...base, fieldData: [{ name: 'e', values: ['a@b.co'] }] })
        .name,
    ).toBe('a@b.co');
    expect(applyFieldMap({ ...base, fieldData: [] }).name).toBe(
      'Instagram lead',
    );
  });

  it("drops answers sent to Don't keep", () => {
    const mapped = applyFieldMap({
      questions,
      fieldMap: fieldMap.map((item) =>
        item.key === 'budget' ? { ...item, target: 'IGNORE' as const } : item,
      ),
      fallbackName: 'Facebook lead',
      fieldData: [
        { name: 'service', values: ['VAT'] },
        { name: 'budget', values: ['5k'] },
      ],
    });
    expect(mapped.requirement).toBe('Which service?: VAT');
  });

  it('cuts a long text with an ellipsis and then also keeps the answers', () => {
    const long = Array.from({ length: 40 }, (_, i) =>
      q(`k${i}`, 'CUSTOM', `Q${i}`),
    );
    const mapped = applyFieldMap({
      questions: long,
      fieldMap: defaultFieldMap(long),
      fallbackName: 'Facebook lead',
      fieldData: long.map((item) => ({
        name: item.key,
        values: ['x'.repeat(100)],
      })),
    });
    expect(mapped.requirement?.length).toBeLessThanOrEqual(2000);
    expect(mapped.requirement?.endsWith('…')).toBe(true);
    expect(mapped.answers).toHaveLength(40);
  });
});

describe('cutRequirement', () => {
  it('leaves a short text and cuts at a whole line when it can', () => {
    expect(cutRequirement(['a: b'])).toEqual({ text: 'a: b', cut: false });
    expect(cutRequirement([])).toEqual({ text: null, cut: false });
    const lines = [
      `x: ${'y'.repeat(897)}`,
      `x: ${'y'.repeat(897)}`,
      `x: ${'y'.repeat(897)}`,
    ];
    const result = cutRequirement(lines);
    expect(result.cut).toBe(true);
    expect(result.text).toBe(`${lines[0]}\n${lines[1]}…`);
  });
});

describe('isTestLead', () => {
  it('is a test only when every value is the testing tool dummy text', () => {
    expect(
      isTestLead([
        { name: 'a', values: ['<test lead: dummy data for a>'] },
        { name: 'b', values: ['<test lead: dummy data for b>'] },
      ]),
    ).toBe(true);
    expect(
      isTestLead([
        { name: 'a', values: ['<test lead: dummy data for a>'] },
        { name: 'b', values: ['Sara'] },
      ]),
    ).toBe(false);
    expect(isTestLead([])).toBe(false);
  });
});
