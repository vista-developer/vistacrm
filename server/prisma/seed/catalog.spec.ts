import { seedServices, STARTER_SERVICES } from './catalog';
import { seedSettings } from './seed-settings';
import { DEFAULT_VAT_RATE } from '../../src/settings/vat';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function serviceFake(existing: number) {
  const count = jest.fn().mockResolvedValue(existing);
  const createMany = jest
    .fn()
    .mockImplementation(({ data }: { data: unknown[] }) =>
      Promise.resolve({ count: data.length }),
    );
  return { tx: { service: { count, createMany } } as Any, count, createMany };
}

function settingFake(existingKeys: string[]) {
  const findUnique = jest
    .fn()
    .mockImplementation(
      ({ where }: { where: { companyId_key: { key: string } } }) =>
        Promise.resolve(
          existingKeys.includes(where.companyId_key.key) ? { id: 'x' } : null,
        ),
    );
  const create = jest.fn().mockResolvedValue({});
  return { tx: { setting: { findUnique, create } } as Any, create };
}

describe('seedServices', () => {
  it('inserts the starter list on an empty company', async () => {
    const { tx, count, createMany } = serviceFake(0);
    const res = await seedServices(tx, 'co1');
    expect(count).toHaveBeenCalledWith({ where: { companyId: 'co1' } });
    expect(createMany).toHaveBeenCalledTimes(1);
    const data = createMany.mock.calls[0][0].data as Array<{
      companyId: string;
      name: string;
      normalizedName: string;
      position: number;
    }>;
    expect(data).toHaveLength(STARTER_SERVICES.length);
    expect(data.every((d) => d.companyId === 'co1')).toBe(true);
    expect(data.map((d) => d.position)).toEqual(data.map((_, i) => i));
    expect(data[0].normalizedName).toBe(data[0].name.toLowerCase());
    expect(res).toEqual({ created: STARTER_SERVICES.length });
  });

  it('inserts nothing when any service exists (archived included)', async () => {
    const { tx, count, createMany } = serviceFake(1);
    const res = await seedServices(tx, 'co1');
    // The count query must not filter out archived rows.
    expect(count.mock.calls[0][0]).toEqual({ where: { companyId: 'co1' } });
    expect(createMany).not.toHaveBeenCalled();
    expect(res).toEqual({ created: 0 });
  });

  it('is idempotent across two runs against a stateful fake', async () => {
    let rows = 0;
    const tx = {
      service: {
        count: jest.fn().mockImplementation(() => Promise.resolve(rows)),
        createMany: jest.fn().mockImplementation(({ data }) => {
          rows += data.length;
          return Promise.resolve({ count: data.length });
        }),
      },
    } as Any;
    expect((await seedServices(tx, 'co1')).created).toBe(
      STARTER_SERVICES.length,
    );
    expect((await seedServices(tx, 'co1')).created).toBe(0);
    expect(rows).toBe(STARTER_SERVICES.length);
  });
});

describe('seedSettings VAT row', () => {
  it('writes VAT with the default rate when absent', async () => {
    const { tx, create } = settingFake(['CURRENCY']);
    const res = await seedSettings(tx, 'co1');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: { companyId: 'co1', key: 'VAT', value: { rate: DEFAULT_VAT_RATE } },
    });
    expect(res.vatCreated).toBe(true);
  });

  it('does not write or change VAT when the row exists', async () => {
    const { tx, create } = settingFake(['CURRENCY', 'VAT']);
    const res = await seedSettings(tx, 'co1');
    expect(create).not.toHaveBeenCalled();
    expect(res.vatCreated).toBe(false);
  });
});
