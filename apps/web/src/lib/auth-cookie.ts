import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "./constants";

const AUTH_COOKIE_MAX_AGE_SECONDS = 3600;

interface AuthCookieOptions {
  httpOnly: boolean;
  sameSite: "lax";
  path: string;
  secure: boolean;
  maxAge?: number;
}

function buildCookieOptions(maxAge?: number): AuthCookieOptions {
  const baseOptions: AuthCookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  };

  if (maxAge !== undefined) {
    baseOptions.maxAge = maxAge;
  }

  return baseOptions;
}

/**
 * Reads the HttpOnly JWT cookie from the incoming Next.js request context.
 */
export async function getAuthToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  const value = cookieStore.get(AUTH_COOKIE_NAME)?.value?.trim();
  return value && value.length > 0 ? value : undefined;
}

/**
 * Attaches the HttpOnly JWT cookie to an outgoing NextResponse.
 */
export function setAuthCookie(response: NextResponse, token: string): void {
  response.cookies.set(
    AUTH_COOKIE_NAME,
    token,
    buildCookieOptions(AUTH_COOKIE_MAX_AGE_SECONDS),
  );
}

/**
 * Clears the HttpOnly JWT cookie on an outgoing NextResponse.
 */
export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE_NAME, "", buildCookieOptions(0));
}
