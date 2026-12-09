import { HttpStatus, Logger } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { HealthController } from '../../health/health.controller';

const UTC_ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function createMockResponse(): {
  response: Response;
  statusMock: jest.Mock;
} {
  const statusMock = jest.fn();
  const response = {
    status: statusMock,
  } as unknown as Response;
  statusMock.mockReturnValue(response);

  return { response, statusMock };
}

describe('HealthController', () => {
  let controller: HealthController;
  let queryRawMock: jest.Mock;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(async () => {
    queryRawMock = jest.fn();
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: queryRawMock,
          },
        },
      ],
    }).compile();

    controller = moduleRef.get<HealthController>(HealthController);
  });

  afterEach(() => {
    loggerErrorSpy.mockRestore();
  });

  it('is publicly accessible without authentication or role guards', () => {
    const controllerGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      HealthController,
    );
    const handlerGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      HealthController.prototype.check,
    );

    expect(controllerGuards).toBeUndefined();
    expect(handlerGuards).toBeUndefined();
  });

  it('returns 200 and status ok with api and database up when SELECT 1 succeeds', async () => {
    queryRawMock.mockResolvedValue([{ '?column?': 1 }]);
    const { response, statusMock } = createMockResponse();

    const result = await controller.check(response);

    expect(queryRawMock).toHaveBeenCalledTimes(1);
    expect(statusMock).toHaveBeenCalledWith(HttpStatus.OK);
    expect(result).toEqual({
      status: 'ok',
      api: 'up',
      database: 'up',
      timestamp: expect.stringMatching(UTC_ISO_REGEX),
    });
  });

  it('sets 503 status and returns sanitized error payload without leaking DB details when SELECT 1 fails with Error', async () => {
    const dbError = new Error(
      'ECONNREFUSED 10.0.0.5:5432 SELECT 1 failed for user prueba',
    );
    queryRawMock.mockRejectedValue(dbError);
    const { response, statusMock } = createMockResponse();

    const result = await controller.check(response);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(statusMock).toHaveBeenCalledWith(503);
    expect(result).toEqual({
      status: 'error',
      api: 'up',
      database: 'down',
      timestamp: expect.stringMatching(UTC_ISO_REGEX),
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('ECONNREFUSED');
    expect(serialized).not.toContain('10.0.0.5');
    expect(serialized).not.toContain('5432');
    expect(serialized).not.toContain('SELECT 1');
    expect(serialized).not.toContain('prueba');

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
  });

  it('sets 503 status and returns sanitized error payload when DB rejects with non-Error', async () => {
    queryRawMock.mockRejectedValue('postgres://prueba:secret@db:5432 down');
    const { response, statusMock } = createMockResponse();

    const result = await controller.check(response);

    expect(statusMock).toHaveBeenCalledWith(503);
    expect(result).toEqual({
      status: 'error',
      api: 'up',
      database: 'down',
      timestamp: expect.stringMatching(UTC_ISO_REGEX),
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('postgres://');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('5432');

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
  });
});
