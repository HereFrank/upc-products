import type { ConfigService } from '@nestjs/config';
import type { JwtSignOptions } from '@nestjs/jwt';

export const ACCESS_TOKEN_COOKIE = 'upc_access_token';

const DEV_FALLBACK_JWT_SECRET =
  'dev-only-change-me-upc-products-jwt-secret-32chars';
const DEFAULT_JWT_EXPIRES_IN: JwtExpiresIn = '1h';
const MIN_PRODUCTION_SECRET_LENGTH = 32;

export type JwtExpiresIn = NonNullable<JwtSignOptions['expiresIn']>;

/**
 * Resolves the server-side HS256 JWT signing secret.
 * Never reads client-supplied headers or request metadata.
 */
export function getJwtSecret(configService?: ConfigService): string {
  const envSecret = (
    configService?.get<string>('JWT_SECRET') ?? process.env.JWT_SECRET
  )?.trim();
  const nodeEnv =
    configService?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;

  if (nodeEnv === 'production') {
    if (!envSecret || envSecret.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `JWT_SECRET environment variable must be set and at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
      );
    }

    return envSecret;
  }

  if (envSecret && envSecret.length > 0) {
    return envSecret;
  }

  return DEV_FALLBACK_JWT_SECRET;
}

/**
 * Resolves the JWT expiration duration, enforcing expiring tokens by default.
 */
export function getJwtExpiresIn(configService?: ConfigService): JwtExpiresIn {
  const envExpiresIn = (
    configService?.get<string>('JWT_EXPIRES_IN') ?? process.env.JWT_EXPIRES_IN
  )?.trim();
  if (envExpiresIn && envExpiresIn.length > 0) {
    return envExpiresIn as JwtExpiresIn;
  }

  return DEFAULT_JWT_EXPIRES_IN;
}
