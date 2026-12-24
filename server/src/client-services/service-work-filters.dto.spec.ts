import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  ListServiceCyclesDto,
  ServiceBoardDto,
  ServiceWorkFiltersDto,
} from './dto/service-cycle.dto';

function problems(
  Dto: new () => object,
  input: Record<string, unknown>,
): { property: string; messages: string[] }[] {
  return validateSync(plainToInstance(Dto, input)).map((error) => ({
    property: error.property,
    messages: Object.values(error.constraints ?? {}),
  }));
}

describe('service work filters: due between and outcomes (plan 26 B)', () => {
  it.each([
    ['filters', ServiceWorkFiltersDto],
    ['list', ListServiceCyclesDto],
    ['board', ServiceBoardDto],
  ] as const)('the %s accepts dates and outcomes', (_name, Dto) => {
    expect(
      problems(Dto, {
        dueFrom: '2026-12-01',
        dueTo: '2026-12-31',
        outcomes: 'ON_TIME,DONE_LATE,SKIPPED,OPEN,LATE_NOW',
      }),
    ).toEqual([]);
    expect(problems(Dto, {})).toEqual([]);
  });

  it('refuses a date that is not real', () => {
    expect(
      problems(ServiceWorkFiltersDto, { dueFrom: '2026-02-30' }).map(
        (p) => p.property,
      ),
    ).toEqual(['dueFrom']);
    expect(
      problems(ServiceWorkFiltersDto, { dueTo: 'soon' }).map((p) => p.property),
    ).toEqual(['dueTo']);
  });

  it('refuses dueTo before dueFrom, on dueTo', () => {
    expect(
      problems(ServiceWorkFiltersDto, {
        dueFrom: '2026-12-10',
        dueTo: '2026-12-09',
      }),
    ).toEqual([
      {
        property: 'dueTo',
        messages: ['Choose a date on or after the first date'],
      },
    ]);
  });

  it('refuses an outcome that does not exist, and more than five', () => {
    expect(
      problems(ServiceWorkFiltersDto, { outcomes: 'FINISHED' }).map(
        (p) => p.property,
      ),
    ).toEqual(['outcomes']);
    expect(
      problems(ServiceWorkFiltersDto, { outcomes: 'FINISHED' })[0]?.messages,
    ).toContain('Choose a valid outcome');
    expect(
      problems(ServiceWorkFiltersDto, {
        outcomes: 'ON_TIME,DONE_LATE,SKIPPED,OPEN,LATE_NOW,ON_TIME2',
      }).map((p) => p.property),
    ).toEqual(['outcomes']);
  });
});
