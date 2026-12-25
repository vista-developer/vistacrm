import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { LiveIoAdapter } from './notifications/live/live-io.adapter';

/** Shared by main.ts and the e2e tests: cookies, CORS, proxy trust. */
export function configureApp(
  app: INestApplication,
  clientUrl: string | undefined = process.env.CLIENT_URL,
): void {
  const origin = clientUrl?.trim().replace(/\/+$/, '');
  if (!origin) throw new Error('[app:setup] CLIENT_URL is required for CORS');
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  (app as NestExpressApplication).set(
    'trust proxy',
    Number.isInteger(hops) && hops >= 0 ? hops : 0,
  );
  app.use(cookieParser());
  // Live notices: Origin pinned to CLIENT_URL, cookie read on the handshake.
  app.useWebSocketAdapter(new LiveIoAdapter(app, origin));
  app.enableCors({
    origin,
    credentials: true,
    methods: 'GET,POST,PATCH,PUT,DELETE',
    allowedHeaders:
      'Content-Type, Authorization, If-Match, X-Quotation-Token, X-Proforma-Token',
    exposedHeaders: 'Retry-After, Content-Disposition, Content-Length',
  });
}
