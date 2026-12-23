import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AddClientServiceDto,
  UpdateClientServiceDto,
} from './dto/client-service.dto';
import {
  ChangeDueDateDto,
  MoveServiceCycleDto,
  UpdateServiceCycleDto,
} from './dto/service-cycle.dto';

async function problems<T extends object>(
  type: new () => T,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(type, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const uuid = '3f2a1c4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';

describe('MoveServiceCycleDto', () => {
  it('accepts a plain move and a Done move with a date and reference', async () => {
    expect(
      await problems(MoveServiceCycleDto, { status: 'IN_REVIEW' }),
    ).toEqual([]);
    expect(
      await problems(MoveServiceCycleDto, {
        status: 'DONE',
        completedOn: '2027-02-01',
        referenceNumber: ' AB-1 ',
      }),
    ).toEqual([]);
  });

  it('refuses an unknown status, a bad date and unknown fields', async () => {
    expect(
      await problems(MoveServiceCycleDto, { status: 'OVERDUE' }),
    ).toContain('status');
    expect(
      await problems(MoveServiceCycleDto, {
        status: 'DONE',
        completedOn: '1 Feb',
      }),
    ).toContain('completedOn');
    expect(
      await problems(MoveServiceCycleDto, { status: 'DONE', assigneeId: uuid }),
    ).toContain('assigneeId');
  });

  it('refuses a skip reason that is too long', async () => {
    expect(
      await problems(MoveServiceCycleDto, {
        status: 'SKIPPED',
        skipReason: 'x'.repeat(501),
      }),
    ).toContain('skipReason');
  });
});

describe('UpdateServiceCycleDto and ChangeDueDateDto', () => {
  it('allows clearing with null and limits the note', async () => {
    expect(await problems(UpdateServiceCycleDto, { note: null })).toEqual([]);
    expect(
      await problems(UpdateServiceCycleDto, { note: 'x'.repeat(2001) }),
    ).toContain('note');
  });

  it('needs a due date and a reason', async () => {
    expect(
      await problems(ChangeDueDateDto, { dueDate: '2027-03-01' }),
    ).toContain('reason');
    expect(
      await problems(ChangeDueDateDto, {
        dueDate: '2027-03-01',
        reason: 'Extension',
      }),
    ).toEqual([]);
  });
});

describe('client service DTOs', () => {
  it('limits the due rule ranges', async () => {
    expect(
      await problems(UpdateClientServiceDto, {
        dueMonthsAfter: 13,
        dueDaysAfter: 0,
      }),
    ).toContain('dueMonthsAfter');
    expect(
      await problems(UpdateClientServiceDto, {
        dueMonthsAfter: null,
        dueDaysAfter: null,
      }),
    ).toEqual([]);
  });

  it('needs the fields to add a service', async () => {
    expect(await problems(AddClientServiceDto, {})).toEqual(
      expect.arrayContaining([
        'accountId',
        'serviceId',
        'frequency',
        'startDate',
        'assigneeId',
      ]),
    );
    expect(
      await problems(AddClientServiceDto, {
        accountId: uuid,
        serviceId: uuid,
        frequency: 'MONTHLY',
        startDate: '2027-01-01',
        assigneeId: uuid,
      }),
    ).toEqual([]);
  });
});
