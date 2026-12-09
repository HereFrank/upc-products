import type { Role } from '@prisma/client';

export interface AuthenticatedUser {
  id: number;
  email: string;
  role: Role;
}

export interface JwtPayload {
  sub: number;
  email: string;
  role: Role;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthenticatedUser;
}

export interface LogoutResponse {
  ok: boolean;
}

export interface MeResponse {
  user: AuthenticatedUser;
}
