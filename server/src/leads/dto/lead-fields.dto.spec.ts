import { createValidationPipe } from '../../common/validation.pipe';
import { UpdateLeadDto } from './lead-fields.dto';

describe('lead update body validation', () => {
  const validate = (body: unknown): Promise<unknown> =>
    createValidationPipe().transform(body, {
      type: 'body',
      metatype: UpdateLeadDto,
    });

  it('accepts a status update', async () => {
    const body = { status: 'CONTACTED' };
    await expect(validate(body)).resolves.toMatchObject(body);
  });

  it('rejects a version in the body (it belongs in If-Match) and unknown properties', async () => {
    await expect(
      validate({
        status: 'CONTACTED',
        expectedUpdatedAt: '2026-12-16T08:00:00.000Z',
      }),
    ).rejects.toThrow('property expectedUpdatedAt should not exist');
    await expect(
      validate({ status: 'CONTACTED', ownerId: 'someone else' }),
    ).rejects.toThrow('property ownerId should not exist');
  });
});
