import { Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthenticatedUser, JwtPayload } from './auth.types';
import { ACCESS_TOKEN_COOKIE, getJwtSecret } from './jwt.config';

function extractJwtFromCookie(request: Request): string | null {
  const rawCookies: unknown = request?.cookies;
  if (typeof rawCookies !== 'object' || rawCookies === null) {
    return null;
  }

  const token = (rawCookies as Record<string, unknown>)[ACCESS_TOKEN_COOKIE];
  return typeof token === 'string' && token.length > 0 ? token : null;
}

function isValidRole(role: unknown): role is Role {
  return role === Role.admin || role === Role.manager;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(@Optional() configService?: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        extractJwtFromCookie,
      ]),
      ignoreExpiration: false,
      algorithms: ['HS256'],
      secretOrKey: getJwtSecret(configService),
    });
  }

  validate(payload: JwtPayload): AuthenticatedUser {
    if (
      typeof payload?.sub !== 'number' ||
      typeof payload?.email !== 'string' ||
      !isValidRole(payload?.role)
    ) {
      throw new UnauthorizedException('Invalid token payload');
    }

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  }
}
