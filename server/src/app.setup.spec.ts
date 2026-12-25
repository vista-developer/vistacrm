import type { INestApplication } from '@nestjs/common';
import { configureApp } from './app.setup';

function fakeApp(): { app: INestApplication; cors: jest.Mock } {
  const cors = jest.fn();
  const app = {
    set: jest.fn(),
    use: jest.fn(),
    useWebSocketAdapter: jest.fn(),
    enableCors: cors,
  } as unknown as INestApplication;
  return { app, cors };
}

describe('configureApp', () => {
  it.each(['', '   ', '///'])(
    'throws instead of enabling CORS when CLIENT_URL is %j',
    (value) => {
      const { app, cors } = fakeApp();
      expect(() => configureApp(app, value)).toThrow(/CLIENT_URL/);
      expect(cors).not.toHaveBeenCalled();
    },
  );

  it('uses the exact (slash-stripped) origin with credentials, never *', () => {
    const { app, cors } = fakeApp();
    configureApp(app, 'http://localhost:3000/');
    expect(cors).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'http://localhost:3000',
        credentials: true,
      }),
    );
  });
});
