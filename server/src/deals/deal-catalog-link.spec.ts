import { assertPickable } from '../catalog/catalog-pick';
import {
  MSG_LINK_BOTH,
  MSG_NO_CATALOG,
  assertCanChangeLink,
  linkValue,
  resolveLink,
} from './deal-catalog-link';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const P1 = '33333333-3333-4333-8333-333333333333';
const none = { serviceId: null, packageId: null };

function refusal(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return (error as { getResponse: () => unknown }).getResponse();
  }
  throw new Error('Expected a refusal');
}

describe('resolveLink', () => {
  it('refuses both ids in one request, on serviceId', () => {
    expect(
      refusal(() => resolveLink(none, { serviceId: S1, packageId: P1 })),
    ).toMatchObject({ fieldErrors: { serviceId: [MSG_LINK_BOTH] } });
  });

  it('setting one id clears the other', () => {
    const toPackage = resolveLink(
      { serviceId: S1, packageId: null },
      { packageId: P1 },
    );
    expect(toPackage.next).toEqual({ serviceId: null, packageId: P1 });
    expect(toPackage.target).toEqual({ kind: 'PACKAGE', id: P1 });
    const toService = resolveLink(
      { serviceId: null, packageId: P1 },
      { serviceId: S1 },
    );
    expect(toService.next).toEqual({ serviceId: S1, packageId: null });
  });

  it('keeps the stored link when nothing is sent or the same id is sent', () => {
    const current = { serviceId: S1, packageId: null };
    expect(resolveLink(current, {})).toMatchObject({
      changed: false,
      target: null,
    });
    expect(resolveLink(current, { serviceId: S1 })).toMatchObject({
      changed: false,
      target: null,
    });
  });

  it('clears with null and has no target to lock', () => {
    const result = resolveLink(
      { serviceId: S1, packageId: null },
      { serviceId: null },
    );
    expect(result).toMatchObject({ next: none, changed: true, target: null });
  });

  it('changing to another service targets the new one', () => {
    expect(
      resolveLink({ serviceId: S1, packageId: null }, { serviceId: S2 }).target,
    ).toEqual({ kind: 'SERVICE', id: S2 });
  });
});

describe('assertCanChangeLink', () => {
  it('allows an unchanged link without CATALOG view', () => {
    expect(() => assertCanChangeLink(false, false)).not.toThrow();
  });

  it('refuses a changed or cleared link without CATALOG view with a 403', () => {
    expect(() => assertCanChangeLink(true, false)).toThrow(MSG_NO_CATALOG);
    expect(() => assertCanChangeLink(true, true)).not.toThrow();
  });
});

describe('assertPickable', () => {
  const archived = { archivedAt: new Date() };
  const active = { archivedAt: null };

  it('refuses a missing item and a newly picked archived one', () => {
    expect(
      refusal(() => assertPickable(null, { kind: 'SERVICE', id: S1 }, null)),
    ).toMatchObject({
      fieldErrors: { serviceId: ['This service no longer exists'] },
    });
    expect(
      refusal(() =>
        assertPickable(archived, { kind: 'PACKAGE', id: P1 }, null),
      ),
    ).toMatchObject({
      fieldErrors: { packageId: ["Archived packages can't be picked"] },
    });
  });

  it('keeps an archived item the deal already has', () => {
    expect(() =>
      assertPickable(
        archived,
        { kind: 'SERVICE', id: S1 },
        { kind: 'SERVICE', id: S1 },
      ),
    ).not.toThrow();
    expect(() =>
      assertPickable(active, { kind: 'SERVICE', id: S1 }, null),
    ).not.toThrow();
  });
});

describe('linkValue', () => {
  it('is kind, id and name', () => {
    const names = new Map([
      [S1, 'Tax filing'],
      [P1, 'Starter'],
    ]);
    expect(linkValue({ serviceId: S1, packageId: null }, names)).toEqual({
      kind: 'SERVICE',
      id: S1,
      name: 'Tax filing',
    });
    expect(linkValue({ serviceId: null, packageId: P1 }, names)).toEqual({
      kind: 'PACKAGE',
      id: P1,
      name: 'Starter',
    });
    expect(linkValue(none, names)).toBeNull();
  });
});
