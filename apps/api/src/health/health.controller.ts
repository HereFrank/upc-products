import {
  Controller,
  Get,
  HttpStatus,
  Logger,
  Res,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { formatUtcIso } from '../common/validation/date.validator';
import { PrismaService } from '../prisma/prisma.service';

const HEALTH_STATUS = {
  OK: 'ok',
  ERROR: 'error',
} as const;

type HealthStatus = (typeof HEALTH_STATUS)[keyof typeof HEALTH_STATUS];

const COMPONENT_STATE = {
  UP: 'up',
  DOWN: 'down',
} as const;

type ComponentState = (typeof COMPONENT_STATE)[keyof typeof COMPONENT_STATE];

export interface HealthCheckResponse {
  status: HealthStatus;
  api: ComponentState;
  database: ComponentState;
  timestamp: string;
}

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthCheckResponse> {
    try {
      await this.prisma.$queryRaw(Prisma.sql`SELECT 1`);
      res.status(HttpStatus.OK);

      return {
        status: HEALTH_STATUS.OK,
        api: COMPONENT_STATE.UP,
        database: COMPONENT_STATE.UP,
        timestamp: formatUtcIso(new Date()),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`Database health check failed: ${message}`, stack);

      res.status(HttpStatus.SERVICE_UNAVAILABLE);

      return {
        status: HEALTH_STATUS.ERROR,
        api: COMPONENT_STATE.UP,
        database: COMPONENT_STATE.DOWN,
        timestamp: formatUtcIso(new Date()),
      };
    }
  }
}
