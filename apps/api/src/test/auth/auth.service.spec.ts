import { UnauthorizedException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../../auth/auth.service';
import type { JwtPayload } from '../../auth/auth.types';
import { getJwtExpiresIn, getJwtSecret } from '../../auth/jwt.config';

interface MockUserRecord {
  id: number;
  email: string;
  passwordHash: string;
  role: Role;
}

describe('AuthService', () => {
  let authService: AuthService;
  let jwtService: JwtService;
  let findUniqueMock: jest.Mock<
    Promise<MockUserRecord | null>,
    [{ where: { email: string } }]
  >;

  beforeEach(async () => {
    findUniqueMock = jest.fn();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: getJwtSecret(),
          signOptions: {
            algorithm: 'HS256',
            expiresIn: getJwtExpiresIn(),
          },
        }),
      ],
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: findUniqueMock,
            },
          },
        },
      ],
    }).compile();

    authService = moduleRef.get<AuthService>(AuthService);
    jwtService = moduleRef.get<JwtService>(JwtService);
  });

  it('issues an HS256 JWT with role and expiration for a valid admin login', async () => {
    const passwordHash = await hash('Admin123!', 10);
    findUniqueMock.mockResolvedValue({
      id: 1,
      email: 'admin@prueba.local',
      passwordHash,
      role: Role.admin,
    });

    const result = await authService.login('  ADMIN@Prueba.Local ', 'Admin123!');

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { email: 'admin@prueba.local' },
    });
    expect(result.user).toEqual({
      id: 1,
      email: 'admin@prueba.local',
      role: Role.admin,
    });
    expect(typeof result.accessToken).toBe('string');

    const [headerSegment] = result.accessToken.split('.');
    const header = JSON.parse(
      Buffer.from(headerSegment, 'base64url').toString('utf8'),
    ) as { alg?: string; typ?: string };
    expect(header.alg).toBe('HS256');

    const verified = await jwtService.verifyAsync<
      JwtPayload & { exp?: number; iat?: number }
    >(result.accessToken, {
      secret: getJwtSecret(),
      algorithms: ['HS256'],
    });
    expect(verified.sub).toBe(1);
    expect(verified.email).toBe('admin@prueba.local');
    expect(verified.role).toBe(Role.admin);
    expect(typeof verified.exp).toBe('number');
    expect(verified.exp).toBeGreaterThan(verified.iat ?? 0);
  });

  it('issues an HS256 JWT with manager role for a valid manager login', async () => {
    const passwordHash = await hash('Manager123!', 10);
    findUniqueMock.mockResolvedValue({
      id: 2,
      email: 'manager@prueba.local',
      passwordHash,
      role: Role.manager,
    });

    const result = await authService.login('manager@prueba.local', 'Manager123!');

    expect(result.user).toEqual({
      id: 2,
      email: 'manager@prueba.local',
      role: Role.manager,
    });

    const verified = await jwtService.verifyAsync<JwtPayload>(
      result.accessToken,
      {
        secret: getJwtSecret(),
        algorithms: ['HS256'],
      },
    );
    expect(verified.sub).toBe(2);
    expect(verified.role).toBe(Role.manager);
  });

  it('throws identical UnauthorizedException for unknown user and wrong password', async () => {
    findUniqueMock.mockResolvedValueOnce(null);

    let unknownUserError: unknown;
    try {
      await authService.login('unknown@prueba.local', 'SomePass123!');
    } catch (error: unknown) {
      unknownUserError = error;
    }

    const passwordHash = await hash('Admin123!', 10);
    findUniqueMock.mockResolvedValueOnce({
      id: 1,
      email: 'admin@prueba.local',
      passwordHash,
      role: Role.admin,
    });

    let wrongPasswordError: unknown;
    try {
      await authService.login('admin@prueba.local', 'WrongPassword!');
    } catch (error: unknown) {
      wrongPasswordError = error;
    }

    expect(unknownUserError).toBeInstanceOf(UnauthorizedException);
    expect(wrongPasswordError).toBeInstanceOf(UnauthorizedException);
    expect((unknownUserError as UnauthorizedException).getResponse()).toEqual(
      (wrongPasswordError as UnauthorizedException).getResponse(),
    );
    expect((unknownUserError as UnauthorizedException).message).toBe(
      'Invalid credentials',
    );
  });
});
