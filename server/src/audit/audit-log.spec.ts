import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { PermissionModule } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService, resolveWindow } from './audit-log.service';
import { toAuditChanges, userIdsIn } from './audit-log-view';
import { ACTION_KIND, actionsOfKinds, kindOfAction } from './audit-kinds';
import { ACTION_ENTITY } from './audit.types';
import { ListAuditLogDto } from './dto/list-audit-log.dto';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

const COMPANY = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';

function requirement(method: string): unknown {
  const handler = (
    AuditLogController.prototype as unknown as Record<string, unknown>
  )[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('audit log routes', () => {
  it.each(['list', 'people'])('%s needs exactly AUDIT_LOG view', (method) => {
    expect(requirement(method)).toEqual({
      module: PermissionModule.AUDIT_LOG,
      action: 'view',
    });
  });

  it('has only read handlers (no edit, delete or export)', () => {
    expect(
      Object.getOwnPropertyNames(AuditLogController.prototype)
        .filter((name) => name !== 'constructor')
        .sort(),
    ).toEqual(['list', 'people']);
  });
});

describe('audit kinds', () => {
  it('gives every action a kind and the same keys as the entity map', () => {
    expect(Object.keys(ACTION_KIND).sort()).toEqual(
      Object.keys(ACTION_ENTITY).sort(),
    );
  });

  it('maps by kind and falls back to a change', () => {
    expect(kindOfAction('lead.reassigned')).toBe('REASSIGNED');
    expect(kindOfAction('dataexport.downloaded')).toBe('EXPORTED');
    expect(kindOfAction('lead.file_opened')).toBe('OPENED');
    expect(kindOfAction('something.new')).toBe('CHANGED');
    expect(actionsOfKinds(['IMPORTED'])).toEqual([
      'importjob.started',
      'importjob.finished',
      'importjob.cancelled',
    ]);
  });
});

describe('audit values', () => {
  it('lists the union of keys in stored order, from null on create', () => {
    expect(toAuditChanges(undefined, { name: 'A', tags: ['x'] })).toEqual([
      { field: 'name', from: null, to: 'A' },
      { field: 'tags', from: null, to: ['x'] },
    ]);
    expect(toAuditChanges({ phone: '1', city: 'a' }, { phone: '2' })).toEqual([
      { field: 'phone', from: '1', to: '2' },
      { field: 'city', from: 'a', to: null },
    ]);
  });

  it('never shows a key that looks like a secret', () => {
    const fields = toAuditChanges(
      { passwordHash: 'h', token: 't', name: 'a' },
      { resetLink: 'l', apiSecret: 's', url: 'u' },
    ).map((c) => c.field);
    expect(fields).toEqual(['name']);
  });

  it('cuts long nested values to compact JSON of at most 2,000 characters', () => {
    const [change] = toAuditChanges(undefined, {
      lines: [{ a: 'x'.repeat(5000) }],
    });
    const value = change?.to as { json: string };
    expect(value.json.length).toBe(2001);
    expect(value.json.endsWith('…')).toBe(true);
  });

  it('finds user ids in the known keys only', () => {
    expect(
      userIdsIn(
        { ownerId: USER, accountId: 'z' },
        { assigneeIds: [COMPANY, USER] },
      ).sort(),
    ).toEqual([COMPANY, USER].sort());
  });
});

describe('resolveWindow', () => {
  it('defaults to the last 30 days up to today', () => {
    expect(resolveWindow({}, '2026-12-24')).toEqual({
      from: '2026-11-25',
      to: '2026-12-24',
    });
  });

  it('refuses a reversed range, a range over 366 days and a bad date', () => {
    expect(() =>
      resolveWindow({ from: '2026-12-02', to: '2026-12-01' }, '2026-12-24'),
    ).toThrow(BadRequestException);
    expect(() =>
      resolveWindow({ from: '2025-01-01', to: '2026-12-01' }, '2026-12-24'),
    ).toThrow(BadRequestException);
    expect(() => resolveWindow({ from: '2026-02-31' }, '2026-12-24')).toThrow(
      BadRequestException,
    );
    expect(
      resolveWindow({ from: '2026-01-01', to: '2026-12-31' }, '2026-12-24'),
    ).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

describe('ListAuditLogDto', () => {
  async function errors(raw: object): Promise<string[]> {
    const dto = plainToInstance(ListAuditLogDto, raw);
    return (await validate(dto)).map((e) => e.property);
  }

  it('accepts good filters, including system', async () => {
    expect(
      await errors({
        page: '2',
        limit: '100',
        from: '2026-12-01',
        actorIds: `${USER},system`,
        entities: 'LEAD,ACCOUNT',
        kinds: 'MONEY',
        entityId: USER,
      }),
    ).toEqual([]);
  });

  it('rejects bad paging and filters', async () => {
    expect(
      (
        await errors({
          limit: '101',
          from: 'yesterday',
          actorIds: 'bob',
          entities: 'NOPE',
          kinds: 'NOPE',
          entityId: 'x',
        })
      ).sort(),
    ).toEqual(['actorIds', 'entities', 'entityId', 'from', 'kinds', 'limit']);
  });
});

describe('AuditLogService.list', () => {
  const user = {
    id: USER,
    companyId: COMPANY,
    company: { id: COMPANY, name: 'Firm', timezone: 'Asia/Dubai' },
  } as unknown as AuthUser;

  function build(rows: unknown[]): {
    service: AuditLogService;
    findMany: jest.Mock;
    count: jest.Mock;
  } {
    const findMany = jest.fn().mockResolvedValue(rows);
    const count = jest.fn().mockResolvedValue(rows.length);
    const prisma = { auditLog: { findMany, count } };
    const users = {
      staffRefs: jest
        .fn()
        .mockResolvedValue([{ id: USER, name: 'Sam', isActive: false }]),
    };
    return {
      service: new AuditLogService(prisma as never, users as never),
      findMany,
      count,
    };
  }

  it('always filters by company, orders newest first and ANDs the filters', async () => {
    const { service, findMany } = build([]);
    const dto = plainToInstance(ListAuditLogDto, {
      actorIds: `${USER},system`,
      kinds: 'IMPORTED',
      entities: 'LEAD',
      entityId: USER,
    });
    await service.list(user, dto);
    const args = (findMany.mock.calls as unknown[][])[0]?.[0] as {
      where: { companyId: string; entityId: string; AND: unknown[] };
      orderBy: unknown;
      take: number;
    };
    expect(args.where.companyId).toBe(COMPANY);
    expect(args.where.entityId).toBe(USER);
    expect(args.where.AND).toHaveLength(3);
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(args.take).toBe(50);
  });

  it('shapes rows with the actor, kind and people', async () => {
    const { service } = build([
      {
        id: 'r1',
        createdAt: new Date('2026-12-20T10:00:00Z'),
        actorId: USER,
        action: 'lead.reassigned',
        entity: 'LEAD',
        entityId: COMPANY,
        before: { ownerId: USER },
        after: { ownerId: USER },
      },
      {
        id: 'r2',
        createdAt: new Date('2026-12-20T09:00:00Z'),
        actorId: null,
        action: 'importjob.started',
        entity: 'IMPORT_JOB',
        entityId: COMPANY,
        before: null,
        after: null,
      },
    ]);
    const page = await service.list(user, new ListAuditLogDto());
    expect(page.items[0]).toMatchObject({
      kind: 'REASSIGNED',
      actor: { id: USER, name: 'Sam', active: false },
    });
    expect(page.items[1]).toMatchObject({ actor: null, changes: [] });
    expect(page.people[USER]).toEqual({ name: 'Sam', active: false });
  });
});

describe('audit log review fixes', () => {
  const A = '33333333-3333-4333-8333-333333333333';

  it('keeps only UUID-shaped user ids and reads team members', () => {
    expect(
      userIdsIn({ ownerId: 'not-an-id' }, { added: [A, 'x'] }, 'TEAM'),
    ).toEqual([A]);
    expect(userIdsIn(null, { added: [A] }, 'LEAD')).toEqual([]);
  });

  it('makes a voided tax invoice a money entry', () => {
    expect(kindOfAction('taxinvoice.voided')).toBe('MONEY');
  });
});
