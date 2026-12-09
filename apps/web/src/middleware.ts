import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME } from "./lib/constants";

/**
 * Enforces basic cookie-presence route gating for login and protected catalog routes.
 */
export function middleware(request: NextRequest): NextResponse {
  const hasSessionCookie = Boolean(
    request.cookies.get(AUTH_COOKIE_NAME)?.value?.trim(),
  );
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/products") && !hasSessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname === "/login" && hasSessionCookie) {
    return NextResponse.redirect(new URL("/products", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/login", "/products/:path*"],
};
