import 'reflect-metadata';
import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { BillingController } from './billing.controller';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

function requirement(method: string): unknown {
  const handler = (
    BillingController.prototype as unknown as Record<string, unknown>
  )[method];
  return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
}

describe('route permissions of feature 22', () => {
  it.each([
    ['list', 'view'],
    ['summary', 'view'],
    ['get', 'view'],
    ['record', 'create'],
    ['receivedList', 'view'],
    ['receivedSummary', 'view'],
    ['waiting', 'view'],
    ['proof', 'view'],
    ['voidPayment', 'delete'],
    ['taxInvoiceList', 'view'],
    ['taxInvoiceSummary', 'view'],
    ['attachPayment', 'edit'],
    ['attachTaxInvoice', 'create'],
    ['taxInvoiceFile', 'view'],
    ['sendOptions', 'send'],
    ['sendTaxInvoice', 'send'],
    ['voidTaxInvoice', 'delete'],
  ])('%s needs BILLING %s', (method, action) => {
    expect(requirement(method)).toEqual({
      module: PermissionModule.BILLING,
      action,
    });
  });

  it('has exactly these 23 handlers', () => {
    const names = Object.getOwnPropertyNames(
      BillingController.prototype,
    ).filter((name) => name !== 'constructor');
    expect(names).toHaveLength(23);
  });
});
