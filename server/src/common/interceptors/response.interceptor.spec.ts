import { type ExecutionContext, StreamableFile } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { ResponseInterceptor } from './response.interceptor';

describe('ResponseInterceptor', () => {
  it('streams files unchanged and still wraps JSON', async () => {
    const intercept = new ResponseInterceptor<unknown>();
    const context = {} as ExecutionContext;
    const stream = new StreamableFile(Buffer.from('file'));
    await expect(
      firstValueFrom(
        intercept.intercept(context, { handle: () => of(stream) }),
      ),
    ).resolves.toBe(stream);
    await expect(
      firstValueFrom(
        intercept.intercept(context, { handle: () => of({ id: 1 }) }),
      ),
    ).resolves.toEqual({ success: true, data: { id: 1 } });
  });
});
