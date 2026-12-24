import 'reflect-metadata';
import { IS_AUTHENTICATED_ONLY_KEY } from '../common/decorators/authenticated-only.decorator';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { DashboardController } from './dashboard.controller';

describe('dashboard route guard metadata', () => {
  const proto = DashboardController.prototype as unknown as Record<
    string,
    object
  >;

  it.each([
    'get',
    'money',
    'leads',
    'leadsByOwner',
    'leadSources',
    'followUpsByOwner',
    'topClients',
    'topStaff',
  ])('%s is for any signed-in user and nothing else', (name) => {
    const handler = proto[name];
    expect(Reflect.getMetadata(IS_AUTHENTICATED_ONLY_KEY, handler)).toBe(true);
    expect(
      Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler),
    ).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
  });

  it('has exactly eight handlers', () => {
    expect(
      Object.getOwnPropertyNames(DashboardController.prototype)
        .filter((name) => name !== 'constructor')
        .sort(),
    ).toEqual([
      'followUpsByOwner',
      'get',
      'leadSources',
      'leads',
      'leadsByOwner',
      'money',
      'topClients',
      'topStaff',
    ]);
  });

  it.each([
    ['get', '/'],
    ['money', 'money'],
    ['leads', 'leads'],
    ['leadsByOwner', 'leads-by-owner'],
    ['leadSources', 'lead-sources'],
    ['followUpsByOwner', 'follow-ups-by-owner'],
    ['topClients', 'top-clients'],
    ['topStaff', 'top-staff'],
  ])('%s answers GET %s', (name, path) => {
    const handler = proto[name];
    expect(Reflect.getMetadata('path', handler)).toBe(path);
    expect(Reflect.getMetadata('method', handler)).toBe(0); // RequestMethod.GET
  });
});
