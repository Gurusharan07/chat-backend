import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './common/app-setup';

async function bootstrap(): Promise<void> {
  // Build the Nest app from the root module (Postgres, Firestore and all features).
  const app = await NestFactory.create(AppModule);
  // Attach input validation and the error-to-HTTP mapping.
  configureApp(app);
  app.enableShutdownHooks();
  // Start listening on PORT (default 3000).
  await app.listen(Number(process.env['PORT'] ?? 3000));
}

void bootstrap();
