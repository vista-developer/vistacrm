import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { HttpExceptionFilter } from './http-exception.filter';

function run(exception: unknown): { status: number; body: unknown } {
  let status = 0;
  let body: unknown;
  const res = {
    status(s: number) {
      status = s;
      return this;
    },
    json(b: unknown) {
      body = b;
    },
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({ method: 'GET', path: '/x' }),
    }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return { status, body };
}

describe('HttpExceptionFilter', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('maps a Prisma-like error to a generic 500 with no raw text', () => {
    const err = Object.assign(
      new Error(
        'Invalid prisma.user.findMany() invocation: secret table detail',
      ),
      { code: 'P2002' },
    );
    const { status, body } = run(err);
    expect(status).toBe(500);
    expect(body).toEqual({ success: false, error: 'Something went wrong' });
    expect(JSON.stringify(body)).not.toContain('prisma');
  });

  it('keeps fieldErrors on a validation 400', () => {
    const { status, body } = run(
      new BadRequestException({
        message: 'bad',
        fieldErrors: { email: ['email must be an email'] },
      }),
    );
    expect(status).toBe(400);
    expect(body).toEqual({
      success: false,
      error: 'bad',
      fieldErrors: { email: ['email must be an email'] },
    });
  });

  it('keeps fieldErrors on a 409 such as a name already taken', () => {
    const { status, body } = run(
      new ConflictException({
        message: 'A service with this name already exists',
        fieldErrors: { name: ['A service with this name already exists'] },
      }),
    );
    expect(status).toBe(409);
    expect(body).toEqual({
      success: false,
      error: 'A service with this name already exists',
      fieldErrors: { name: ['A service with this name already exists'] },
    });
  });

  it('maps ThrottlerException to a 429 envelope', () => {
    const { status, body } = run(
      new ThrottlerException('Too many attempts. Try again in 5 seconds.'),
    );
    expect(status).toBe(429);
    expect(body).toEqual({
      success: false,
      error: 'Too many attempts. Try again in 5 seconds.',
    });
  });

  it('does not leak fieldErrors on non-400 statuses', () => {
    const { body } = run(new UnauthorizedException('nope'));
    expect(body).toEqual({ success: false, error: 'nope' });
  });
});
