import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import cookieParser from 'cookie-parser';
import type { IncomingMessage } from 'node:http';
import type { Server, ServerOptions } from 'socket.io';
import {
  LIVE_MAX_HTTP_BUFFER_BYTES,
  LIVE_PING_INTERVAL_MS,
  LIVE_PING_TIMEOUT_MS,
} from '../../common/constants';

type AllowRequest = NonNullable<ServerOptions['allowRequest']>;

/**
 * The Origin check (plan 28c, 4.4): only the app's own origin may open a
 * socket. No Origin is refused. Socket.IO's `cors` option does not stop a
 * WebSocket upgrade, so this closes cross-site WebSocket hijacking.
 */
export function originAllowed(
  origin: string | undefined,
  clientUrl: string,
): boolean {
  return origin !== undefined && origin === clientUrl;
}

type EngineHandler = (
  req: IncomingMessage,
  res: unknown,
  next: (error?: unknown) => void,
) => void;

/**
 * Socket.IO settings for live notifications: CORS and Origin pinned to
 * `CLIENT_URL`, no bundled client, small messages, the cookie parsed on the
 * handshake request, and the pings that keep a proxy's read timeout quiet.
 */
export class LiveIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly clientUrl: string,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const allowRequest: AllowRequest = (req, callback) => {
      callback(null, originAllowed(req.headers.origin, this.clientUrl));
    };
    const server = super.createIOServer(port, {
      ...options,
      cors: { origin: this.clientUrl, credentials: true },
      allowRequest,
      serveClient: false,
      maxHttpBufferSize: LIVE_MAX_HTTP_BUFFER_BYTES,
      pingInterval: LIVE_PING_INTERVAL_MS,
      pingTimeout: LIVE_PING_TIMEOUT_MS,
    }) as Server;
    const parse = cookieParser() as unknown as EngineHandler;
    server.engine.use(parse);
    return server;
  }
}
