import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DomainExceptionFilter } from './domain-exception.filter';

/** Shared by main.ts and the e2e tests so both run the same pipeline. */
export function configureApp(app: INestApplication): void {
  // Validate every request: strip unknown fields, reject extras, convert types.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  // Turn domain errors into 400 / 403 / 404 responses.
  app.useGlobalFilters(new DomainExceptionFilter());
}
