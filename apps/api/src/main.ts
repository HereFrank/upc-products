import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

const DEFAULT_CORS_ORIGIN = 'http://localhost:3001';
const DEFAULT_PORT = 3000;

function parseCorsOrigins(rawOrigins?: string): string[] {
  if (!rawOrigins) {
    return [DEFAULT_CORS_ORIGIN];
  }

  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  return origins.length > 0 ? origins : [DEFAULT_CORS_ORIGIN];
}

function parsePort(rawPort?: string): number {
  const parsedPort = Number(rawPort);
  return Number.isInteger(parsedPort) && parsedPort > 0
    ? parsedPort
    : DEFAULT_PORT;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const corsOrigins = parseCorsOrigins(configService.get<string>('CORS_ORIGIN'));
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  const port = parsePort(configService.get<string>('PORT'));
  await app.listen(port);
}

void bootstrap();
