import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { validateEnv } from './common/config/env';

async function bootstrap(): Promise<void> {
  const env = validateEnv();
  const app = await NestFactory.create(AppModule, {
    // The payment webhook is verified over the raw bytes (plan 19b, 4.3).
    rawBody: true,
  });
  configureApp(app, env.clientUrl);
  // Timers and the database connection stop cleanly on SIGTERM and SIGINT.
  app.enableShutdownHooks();
  await app.listen(env.port);
}

bootstrap().catch((error: unknown) => {
  console.error(
    `[bootstrap] failed to start: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  process.exit(1);
});
