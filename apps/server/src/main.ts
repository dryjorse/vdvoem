import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { runMigrations } from './migrate.js';
import { RedisIoAdapter } from './realtime/redis-io.adapter.js';

async function bootstrap() {
  if (process.env.MIGRATE_ON_START === 'true') await runMigrations();
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.enableShutdownHooks();
  if (config.redisUrl) {
    const adapter = new RedisIoAdapter(app, config.redisUrl);
    await adapter.connect();
    app.useWebSocketAdapter(adapter);
  }
  await app.listen(config.port, '0.0.0.0');
}
await bootstrap();
