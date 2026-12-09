import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  Controller,
  Get,
  type INestApplication,
  Logger,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import cookieParser from 'cookie-parser';
import { AuthModule } from '../../auth/auth.module';
import type { AuthenticatedUser, JwtPayload, LoginResponse } from '../../auth/auth.types';
import { CurrentUser } from '../../auth/current-user.decorator';
import { ACCESS_TOKEN_COOKIE, getJwtSecret } from '../../auth/jwt.config';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles } from '../../auth/roles.decorator';
import { RolesGuard } from '../../auth/roles.guard';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';

const TEST_JWT_SECRET =
  'test-only-configservice-jwt-secret-minimum-32-chars-ok';
const DEV_FALLBACK_JWT_SECRET =
  'dev-only-change-me-upc-products-jwt-secret-32chars';

interface InMemoryUser {
  id: number;
  email: string;
  passwordHash: string;
  role: Role;
}

interface ErrorPayload {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
}

interface RoleRouteResponse {
  ok: true;
  user: AuthenticatedUser;
}

@Controller('test-auth')
class TestRbacAndErrorsController {
  @Get('admin-only')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin)
  adminOnly(@CurrentUser() user: AuthenticatedUser): RoleRouteResponse {
    return { ok: true, user };
  }

  @Get('admin-or-manager')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.admin, Role.manager)
  adminOrManager(@CurrentUser() user: AuthenticatedUser): RoleRouteResponse {
    return { ok: true, user };
  }

  @Get('unexpected-error')
  unexpectedError(): never {
    const error = new Error(
      'SELECT * FROM users WHERE password_hash = $1 failed unexpectedly',
    );
    error.stack =
      'Error: SQL failure\n    at UserRepo.find (/app/src/user.repo.ts:88:12)';
    throw error;
  }

  @Get('prisma-p2002')
  prismaUniqueConflict(): never {
    throw new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`email`)',
      {
        code: 'P2002',
        clientVersion: '6.19.3',
      },
    );
  }
}

function getSetCookies(headers: Headers): string[] {
  const maybeHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof maybeHeaders.getSetCookie === 'function') {
    return maybeHeaders.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(';')[0]?.trim() ?? '';
}

function createUnsignedAlgNoneToken(payload: JwtPayload): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  ).toString('base64url');
  return `${header}.${body}.`;
}

function createHs384Token(payload: JwtPayload, secret: string): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS384', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  ).toString('base64url');
  const signingInput = `${header}.${body}`;
  const signature = createHmac('sha384', secret)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

describe('AuthModule + RolesGuard + AllExceptionsFilter (HTTP + DI)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let loggerErrorSpy: jest.SpyInstance;
  let originalJwtSecret: string | undefined;
  let originalNodeEnv: string | undefined;

  const users: InMemoryUser[] = [];

  beforeAll(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    originalNodeEnv = process.env.NODE_ENV;
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'test';

    loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const [adminHash, managerHash] = await Promise.all([
      hash('Admin123!', 4),
      hash('Manager123!', 4),
    ]);

    users.push(
      {
        id: 1,
        email: 'admin@prueba.local',
        passwordHash: adminHash,
        role: Role.admin,
      },
      {
        id: 2,
        email: 'manager@prueba.local',
        passwordHash: managerHash,
        role: Role.manager,
      },
    );

    const mockPrismaService = {
      user: {
        findUnique: jest.fn(
          async ({
            where,
          }: {
            where: { email?: string; id?: number };
          }): Promise<InMemoryUser | null> => {
            if (where.email !== undefined) {
              return users.find((user) => user.email === where.email) ?? null;
            }
            if (where.id !== undefined) {
              return users.find((user) => user.id === where.id) ?? null;
            }
            return null;
          },
        ),
      },
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: TEST_JWT_SECRET,
              JWT_EXPIRES_IN: '1h',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
      ],
      controllers: [TestRbacAndErrorsController],
      providers: [
        {
          provide: APP_FILTER,
          useClass: AllExceptionsFilter,
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    jwtService = moduleRef.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app?.close();
    loggerErrorSpy?.mockRestore();

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }

    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  async function loginAs(
    email: string,
    password: string,
  ): Promise<{
    response: Response;
    body: LoginResponse;
    cookieHeader: string;
  }> {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = (await response.json()) as LoginResponse;
    const setCookies = getSetCookies(response.headers);
    const cookieHeader = setCookies.map(extractCookiePair).join('; ');
    return { response, body, cookieHeader };
  }

  it('rejects GET /auth/login PO trap with 404', async () => {
    const response = await fetch(`${baseUrl}/auth/login`);
    expect(response.status).toBe(404);
  });

  it('rejects invalid login DTO payloads and extra fields with 400', async () => {
    const invalidPayloads: Array<Record<string, unknown>> = [
      { email: 'not-an-email', password: 'Password123!' },
      { email: 'admin@prueba.local', password: '' },
      { email: 'admin@prueba.local' },
      {
        email: 'admin@prueba.local',
        password: 'Admin123!',
        role: 'admin',
      },
    ];

    for (const payload of invalidPayloads) {
      const response = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(response.status).toBe(400);
      expect(getSetCookies(response.headers)).toHaveLength(0);
    }
  });

  it('returns identical 401 Invalid credentials and no Set-Cookie for unknown email vs wrong password', async () => {
    const unknownResponse = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'nonexistent@prueba.local',
        password: 'SomePassword123!',
      }),
    });
    const wrongPassResponse = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@prueba.local',
        password: 'WrongPassword123!',
      }),
    });

    expect(unknownResponse.status).toBe(401);
    expect(wrongPassResponse.status).toBe(401);
    expect(getSetCookies(unknownResponse.headers)).toHaveLength(0);
    expect(getSetCookies(wrongPassResponse.headers)).toHaveLength(0);

    const unknownBody = (await unknownResponse.json()) as ErrorPayload;
    const wrongPassBody = (await wrongPassResponse.json()) as ErrorPayload;

    expect(unknownBody.statusCode).toBe(401);
    expect(unknownBody.error).toBe('Unauthorized');
    expect(unknownBody.message).toBe('Invalid credentials');
    expect(wrongPassBody.statusCode).toBe(unknownBody.statusCode);
    expect(wrongPassBody.error).toBe(unknownBody.error);
    expect(wrongPassBody.message).toBe(unknownBody.message);
  });

  it('issues HttpOnly SameSite=Lax cookie and HS256 JWT with role and exp for admin and manager', async () => {
    const credentials: Array<{
      email: string;
      password: string;
      expectedRole: Role;
    }> = [
      {
        email: 'admin@prueba.local',
        password: 'Admin123!',
        expectedRole: Role.admin,
      },
      {
        email: 'manager@prueba.local',
        password: 'Manager123!',
        expectedRole: Role.manager,
      },
    ];

    for (const cred of credentials) {
      const { response, body } = await loginAs(cred.email, cred.password);
      expect(response.status).toBe(200);
      expect(body.user.email).toBe(cred.email);
      expect(body.user.role).toBe(cred.expectedRole);
      expect(typeof body.accessToken).toBe('string');

      const setCookies = getSetCookies(response.headers);
      const authCookie = setCookies.find((cookie) =>
        cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
      );
      expect(authCookie).toBeDefined();
      expect(authCookie?.toLowerCase()).toContain('httponly');
      expect(authCookie?.toLowerCase()).toContain('samesite=lax');

      const [headerPart] = body.accessToken.split('.');
      const decodedHeader = JSON.parse(
        Buffer.from(headerPart, 'base64url').toString('utf8'),
      ) as { alg?: string };
      expect(decodedHeader.alg).toBe('HS256');

      const verified = await jwtService.verifyAsync<
        JwtPayload & { exp?: number; iat?: number }
      >(body.accessToken, {
        secret: TEST_JWT_SECRET,
        algorithms: ['HS256'],
      });
      expect(verified.role).toBe(cred.expectedRole);
      expect(verified.email).toBe(cred.email);
      expect(typeof verified.exp).toBe('number');
      expect(verified.exp).toBeGreaterThan(verified.iat ?? 0);
    }
  });

  it('authenticates /auth/me via Cookie and Bearer header, and rejects unauthenticated requests', async () => {
    const unauth = await fetch(`${baseUrl}/auth/me`);
    expect(unauth.status).toBe(401);

    const { body, cookieHeader } = await loginAs(
      'admin@prueba.local',
      'Admin123!',
    );

    const cookieResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: { cookie: cookieHeader },
    });
    expect(cookieResponse.status).toBe(200);
    expect(await cookieResponse.json()).toEqual({
      user: {
        id: 1,
        email: 'admin@prueba.local',
        role: Role.admin,
      },
    });

    const bearerResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(bearerResponse.status).toBe(200);
    expect(await bearerResponse.json()).toEqual({
      user: {
        id: 1,
        email: 'admin@prueba.local',
        role: Role.admin,
      },
    });
  });

  it('rejects attacker-signed JWT with X-Jwt-Secret, dev fallback secret, alg=none, HS384, and expired JWT', async () => {
    const adminPayload: JwtPayload = {
      sub: 1,
      email: 'admin@prueba.local',
      role: Role.admin,
    };

    const attackerSecret = 'attacker-controlled-secret-1234567890';
    const attackerToken = await jwtService.signAsync(adminPayload, {
      secret: attackerSecret,
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    const attackerResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: {
        authorization: `Bearer ${attackerToken}`,
        'x-jwt-secret': attackerSecret,
      },
    });
    expect(attackerResponse.status).toBe(401);

    const devFallbackToken = await jwtService.signAsync(adminPayload, {
      secret: DEV_FALLBACK_JWT_SECRET,
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    const devFallbackResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${devFallbackToken}` },
    });
    expect(devFallbackResponse.status).toBe(401);

    const algNoneToken = createUnsignedAlgNoneToken(adminPayload);
    const algNoneResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${algNoneToken}` },
    });
    expect(algNoneResponse.status).toBe(401);

    const hs384Token = createHs384Token(adminPayload, TEST_JWT_SECRET);
    const hs384Response = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${hs384Token}` },
    });
    expect(hs384Response.status).toBe(401);

    const expiredToken = await jwtService.signAsync(adminPayload, {
      secret: TEST_JWT_SECRET,
      algorithm: 'HS256',
      expiresIn: '-10s',
    });
    const expiredResponse = await fetch(`${baseUrl}/auth/me`, {
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    expect(expiredResponse.status).toBe(401);
  });

  it('clears upc_access_token cookie on POST /auth/logout', async () => {
    const { cookieHeader } = await loginAs('admin@prueba.local', 'Admin123!');

    const logoutResponse = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { cookie: cookieHeader },
    });
    expect(logoutResponse.status).toBe(200);
    expect(await logoutResponse.json()).toEqual({ ok: true });

    const setCookies = getSetCookies(logoutResponse.headers);
    const clearedCookie = setCookies.find((cookie) =>
      cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=;`),
    );
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie?.toLowerCase()).toContain('httponly');
    expect(clearedCookie?.toLowerCase()).toContain('samesite=lax');

    const clearedPair = extractCookiePair(clearedCookie ?? '');
    const afterLogoutMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { cookie: clearedPair },
    });
    expect(afterLogoutMe.status).toBe(401);
  });

  it('enforces RolesGuard for unauthenticated, manager, and admin users', async () => {
    const unauthAdminRoute = await fetch(`${baseUrl}/test-auth/admin-only`);
    expect(unauthAdminRoute.status).toBe(401);

    const unauthBothRoute = await fetch(`${baseUrl}/test-auth/admin-or-manager`);
    expect(unauthBothRoute.status).toBe(401);

    const adminLogin = await loginAs('admin@prueba.local', 'Admin123!');
    const managerLogin = await loginAs('manager@prueba.local', 'Manager123!');

    const managerOnAdminOnly = await fetch(`${baseUrl}/test-auth/admin-only`, {
      headers: { cookie: managerLogin.cookieHeader },
    });
    expect(managerOnAdminOnly.status).toBe(403);

    const adminOnAdminOnly = await fetch(`${baseUrl}/test-auth/admin-only`, {
      headers: { cookie: adminLogin.cookieHeader },
    });
    expect(adminOnAdminOnly.status).toBe(200);

    const managerOnBoth = await fetch(`${baseUrl}/test-auth/admin-or-manager`, {
      headers: { cookie: managerLogin.cookieHeader },
    });
    expect(managerOnBoth.status).toBe(200);

    const adminOnBoth = await fetch(`${baseUrl}/test-auth/admin-or-manager`, {
      headers: { cookie: adminLogin.cookieHeader },
    });
    expect(adminOnBoth.status).toBe(200);
  });

  it('sanitizes unexpected 500 errors with X-Request-Id and maps Prisma P2002 to 409', async () => {
    const errorResponse = await fetch(`${baseUrl}/test-auth/unexpected-error`);
    expect(errorResponse.status).toBe(500);

    const requestIdHeader = errorResponse.headers.get('x-request-id');
    expect(requestIdHeader).toBeTruthy();

    const errorBody = (await errorResponse.json()) as ErrorPayload;
    expect(errorBody).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      requestId: requestIdHeader,
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });

    const serialized = JSON.stringify(errorBody);
    expect(serialized).not.toContain('SELECT * FROM users');
    expect(serialized).not.toContain('password_hash');
    expect(serialized).not.toContain('UserRepo.find');

    const conflictResponse = await fetch(`${baseUrl}/test-auth/prisma-p2002`, {
      headers: { 'x-request-id': 'trace-p2002-http' },
    });
    expect(conflictResponse.status).toBe(409);
    expect(conflictResponse.headers.get('x-request-id')).toBe('trace-p2002-http');

    const conflictBody = (await conflictResponse.json()) as ErrorPayload;
    expect(conflictBody).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'A record with this unique value already exists',
      requestId: 'trace-p2002-http',
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
    });
  });

  it('fails closed in getJwtSecret when NODE_ENV=production and JWT_SECRET is missing or < 32 chars', () => {
    const createMockConfigService = (
      values: Record<string, string | undefined>,
    ): ConfigService =>
      ({
        get: <T = string>(key: string): T | undefined =>
          values[key] as T | undefined,
      }) as ConfigService;

    expect(() =>
      getJwtSecret(
        createMockConfigService({
          NODE_ENV: 'production',
          JWT_SECRET: undefined,
        }),
      ),
    ).toThrow(
      'JWT_SECRET environment variable must be set and at least 32 characters in production',
    );

    expect(() =>
      getJwtSecret(
        createMockConfigService({
          NODE_ENV: 'production',
          JWT_SECRET: '1234567890123456789012345678901',
        }),
      ),
    ).toThrow(
      'JWT_SECRET environment variable must be set and at least 32 characters in production',
    );

    const validProdSecret = '12345678901234567890123456789012';
    expect(
      getJwtSecret(
        createMockConfigService({
          NODE_ENV: 'production',
          JWT_SECRET: validProdSecret,
        }),
      ),
    ).toBe(validProdSecret);
  });
});
