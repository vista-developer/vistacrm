import { PayloadTooLargeException } from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import {
  ImportTooLargeInterceptor,
  MSG_FILE_TOO_BIG,
} from './import-too-large.interceptor';

const run = (error: unknown): Promise<unknown> =>
  lastValueFrom(
    new ImportTooLargeInterceptor().intercept({} as never, {
      handle: () => throwError(() => error),
    }),
  );

describe('ImportTooLargeInterceptor', () => {
  it('rewrites the upload layer 413 in plain words, keeping the status', async () => {
    const error = await run(
      new PayloadTooLargeException('File too large'),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PayloadTooLargeException);
    expect((error as PayloadTooLargeException).message).toBe(MSG_FILE_TOO_BIG);
    expect(MSG_FILE_TOO_BIG).toBe(
      'The file is larger than 5 MB. Split it into smaller files.',
    );
  });

  it('leaves other errors alone', async () => {
    const other = new Error('x');
    await expect(run(other)).rejects.toBe(other);
  });
});
