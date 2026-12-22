import { createValidationPipe } from '../../common/validation.pipe';
import { AttachTaxInvoiceDto } from './attach-tax-invoice.dto';

function validate(body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, {
    type: 'body',
    metatype: AttachTaxInvoiceDto,
  });
}

const ok = {
  invoiceNumber: '  INV-1 ',
  issueDate: '2027-01-05',
  subtotal: '100.00',
  vatAmount: '5.00',
};

describe('AttachTaxInvoiceDto', () => {
  it('accepts a body and trims the number', async () => {
    const out = (await validate(ok)) as AttachTaxInvoiceDto;
    expect(out.invoiceNumber).toBe('INV-1');
  });

  it('never accepts a total from the client', async () => {
    await expect(validate({ ...ok, total: '105.00' })).rejects.toBeDefined();
  });

  it('refuses a bad date or amount', async () => {
    await expect(
      validate({ ...ok, issueDate: '2027-13-40' }),
    ).rejects.toBeDefined();
    await expect(validate({ ...ok, subtotal: 'abc' })).rejects.toBeDefined();
  });
});
