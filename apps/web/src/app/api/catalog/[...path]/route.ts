import { NextResponse, type NextRequest } from "next/server";
import { clearAuthCookie, getAuthToken } from "@/lib/auth-cookie";
import { getApiUrl } from "@/lib/env";

const ALLOWED_CATALOG_PREFIXES = new Set(["products", "categories"]);
const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;
const METHODS_WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

interface CatalogRouteContext {
  params: Promise<{ path: string[] }>;
}

function isValidPathSegments(segments: string[]): boolean {
  if (segments.length === 0) {
    return false;
  }

  if (!ALLOWED_CATALOG_PREFIXES.has(segments[0])) {
    return false;
  }

  return segments.every((segment) => SAFE_SEGMENT_REGEX.test(segment));
}

async function parseUpstreamPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

async function proxyCatalogRequest(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  const { path } = await context.params;
  if (!isValidPathSegments(path)) {
    return NextResponse.json(
      {
        statusCode: 404,
        error: "Not Found",
        message: "Ruta de catálogo no permitida.",
      },
      { status: 404 },
    );
  }

  const token = await getAuthToken();
  if (!token) {
    return NextResponse.json(
      {
        statusCode: 401,
        error: "Unauthorized",
        message: "Sesión requerida para acceder al catálogo.",
      },
      { status: 401 },
    );
  }

  const encodedPath = path.map((segment) => encodeURIComponent(segment)).join("/");
  const targetUrl = `${getApiUrl()}/${encodedPath}${request.nextUrl.search}`;

  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);

  let body: string | undefined;
  if (METHODS_WITH_BODY.has(request.method)) {
    const rawBody = await request.text();
    if (rawBody.length > 0) {
      headers.set("Content-Type", "application/json");
      body = rawBody;
    }
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      {
        statusCode: 502,
        error: "Bad Gateway",
        message: "No fue posible conectar con el servicio del catálogo.",
      },
      { status: 502 },
    );
  }

  const payload = await parseUpstreamPayload(upstreamResponse);
  const response = NextResponse.json(payload ?? {}, {
    status: upstreamResponse.status,
  });

  const requestId = upstreamResponse.headers.get("x-request-id");
  if (requestId) {
    response.headers.set("X-Request-Id", requestId);
  }

  if (upstreamResponse.status === 401) {
    clearAuthCookie(response);
  }

  return response;
}

export function GET(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  return proxyCatalogRequest(request, context);
}

export function POST(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  return proxyCatalogRequest(request, context);
}

export function PUT(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  return proxyCatalogRequest(request, context);
}

export function PATCH(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  return proxyCatalogRequest(request, context);
}

export function DELETE(
  request: NextRequest,
  context: CatalogRouteContext,
): Promise<NextResponse> {
  return proxyCatalogRequest(request, context);
}
