import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

const DEV_FALLBACK_DATABASE_URL =
  'postgresql://prueba:prueba123@localhost:5432/productos_upc';

function resolveDatabaseUrl(configService?: ConfigService): string | undefined {
  const envUrl = (
    configService?.get<string>('DATABASE_URL') ?? process.env.DATABASE_URL
  )?.trim();

  if (envUrl) {
    return envUrl;
  }

  const nodeEnv =
    configService?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;

  if (nodeEnv !== 'production') {
    return DEV_FALLBACK_DATABASE_URL;
  }

  return undefined;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly hasDatabaseUrl: boolean;

  constructor(@Optional() configService?: ConfigService) {
    const databaseUrl = resolveDatabaseUrl(configService);
    super(databaseUrl ? { datasourceUrl: databaseUrl } : undefined);
    this.hasDatabaseUrl = Boolean(databaseUrl);
  }

  async onModuleInit(): Promise<void> {
    if (!this.hasDatabaseUrl) {
      throw new Error(
        'DATABASE_URL environment variable is required in production',
      );
    }

    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
