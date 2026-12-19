import { StoredContentRegistry } from './stored-content.registry';

describe('StoredContentRegistry', () => {
  it('reports a key used by a registered owner', async () => {
    const registry = new StoredContentRegistry();
    registry.register({
      key: 'quotations',
      isUsed: (key) => Promise.resolve(key === 'documents/a.pdf'),
    });
    registry.register({
      key: 'logo',
      isUsed: (key) => Promise.resolve(key === 'branding/c/logo/x.png'),
    });
    expect((await registry.use('documents/a.pdf')).used).toBe(true);
    expect((await registry.use('branding/c/logo/x.png')).used).toBe(true);
    expect((await registry.use('other')).used).toBe(false);
  });

  it('names a check that failed so the content is kept', async () => {
    const registry = new StoredContentRegistry();
    registry.register({
      key: 'broken',
      isUsed: () => Promise.reject(new Error('db down')),
    });
    const result = await registry.use('k');
    expect(result.used).toBe(false);
    expect(result.failed).toEqual(['broken']);
  });
});
