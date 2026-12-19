import { settleFailedUpload } from './settle-upload';

type Cleanup = Parameters<typeof settleFailedUpload>[0];

function cleanup(claimed: boolean): {
  fake: Cleanup;
  remove: jest.Mock;
} {
  const remove = jest.fn().mockResolvedValue('removed');
  return {
    fake: { claim: jest.fn().mockResolvedValue(claimed), remove },
    remove,
  };
}

describe('settleFailedUpload', () => {
  it('removes the content when the row was claimed', async () => {
    const { fake, remove } = cleanup(true);
    const findSaved = jest.fn();
    const result = await settleFailedUpload(fake, 'k', findSaved, jest.fn());
    expect(result).toBeNull();
    expect(remove).toHaveBeenCalledWith('k');
    expect(findSaved).not.toHaveBeenCalled();
  });

  it('returns the saved record when the row is gone and a record exists', async () => {
    const { fake, remove } = cleanup(false);
    const result = await settleFailedUpload(
      fake,
      'k',
      () => Promise.resolve({ id: 'saved' }),
      jest.fn(),
    );
    expect(result).toEqual({ id: 'saved' });
    expect(remove).not.toHaveBeenCalled();
  });

  it('reports a failure and returns null', async () => {
    const { fake } = cleanup(false);
    const onError = jest.fn();
    const result = await settleFailedUpload(
      fake,
      'k',
      () => Promise.reject(new Error('db')),
      onError,
    );
    expect(result).toBeNull();
    expect(onError).toHaveBeenCalled();
  });
});
