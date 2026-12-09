import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter } from '../../../common/filters/all-exceptions.filter';

interface MockResponseState {
  statusCode: number | null;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

function createMockHost(requestHeaders: Record<string, string> = {}): {
  host: ArgumentsHost;
  state: MockResponseState;
} {
  const state: MockResponseState = {
    statusCode: null,
    headers: {},
    body: null,
  };

  const response = {
    setHeader: (name: string, value: string) => {
      state.headers[name.toLowerCase()] = value;
    },
    status: (code: number) => {
      state.statusCode = code;
      return response;
    },
    json: (payload: Record<string, unknown>) => {
      state.body = payload;
      return response;
    },
  };

  const request = {
    method: 'GET',
    url: '/products',
    headers: requestHeaders,
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
      getNext: () => undefined,
    }),
  } as unknown as ArgumentsHost;

  return { host, state };
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    loggerErrorSpy.mockRestore();
  });

  it('sanitizes 500 errors without leaking stack trace or SQL and includes requestId', () => {
    const { host, state } = createMockHost();
    const internalError = new Error(
      'SELECT * FROM users WHERE password_hash = $1 failed at line 42',
    );
    internalError.stack =
      'Error: SQL leak\n    at Repository.find (/app/src/repo.ts:42:11)';

    filter.catch(internalError, host);

    expect(state.statusCode).toBe(500);
    expect(state.headers['x-request-id']).toBeDefined();
    expect(state.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(state.body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      requestId: state.headers['x-request-id'],
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });
    const serialized = JSON.stringify(state.body);
    expect(serialized).not.toContain('SELECT * FROM users');
    expect(serialized).not.toContain('Repository.find');
    expect(loggerErrorSpy).toHaveBeenCalled();
  });

  it('maps Prisma P2002 unique constraint violation to 409 Conflict', () => {
    const { host, state } = createMockHost({ 'x-request-id': 'req-p2002-1' });
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`upcCode`)',
      {
        code: 'P2002',
        clientVersion: '6.19.3',
      },
    );

    filter.catch(prismaError, host);

    expect(state.statusCode).toBe(409);
    expect(state.headers['x-request-id']).toBe('req-p2002-1');
    expect(state.body).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'A record with this unique value already exists',
      requestId: 'req-p2002-1',
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });
  });

  it('maps Prisma P2025 record not found to 404 Not Found', () => {
    const { host, state } = createMockHost();
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Record to update not found.',
      {
        code: 'P2025',
        clientVersion: '6.19.3',
      },
    );

    filter.catch(prismaError, host);

    expect(state.statusCode).toBe(404);
    expect(state.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Resource not found',
      requestId: state.headers['x-request-id'],
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });
  });

  it('preserves HttpException status and messages', () => {
    const { host, state } = createMockHost({ 'x-request-id': 'req-http-1' });
    const badRequest = new BadRequestException([
      'email must be an email',
      'password should not be empty',
    ]);

    filter.catch(badRequest, host);

    expect(state.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(state.headers['x-request-id']).toBe('req-http-1');
    expect(state.body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['email must be an email', 'password should not be empty'],
      requestId: 'req-http-1',
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });

    const customHttp = new HttpException('Forbidden resource', HttpStatus.FORBIDDEN);
    const second = createMockHost();
    filter.catch(customHttp, second.host);

    expect(second.state.statusCode).toBe(403);
    expect(second.state.body?.message).toBe('Forbidden resource');
  });
});
