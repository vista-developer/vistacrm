import 'reflect-metadata';
import { IS_AUTHENTICATED_ONLY_KEY } from '../common/decorators/authenticated-only.decorator';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { SearchController } from './search.controller';

describe('search route guard metadata', () => {
  const handler = (
    SearchController.prototype as unknown as Record<string, object>
  )['get'];

  it('is for any signed-in user and nothing else', () => {
    expect(Reflect.getMetadata(IS_AUTHENTICATED_ONLY_KEY, handler)).toBe(true);
    expect(
      Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler),
    ).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
  });

  it('has exactly one handler', () => {
    expect(
      Object.getOwnPropertyNames(SearchController.prototype).filter(
        (name) => name !== 'constructor',
      ),
    ).toEqual(['get']);
  });
});
