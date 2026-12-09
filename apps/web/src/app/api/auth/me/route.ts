import { NextResponse } from "next/server";
import { clearAuthCookie, getAuthToken } from "@/lib/auth-cookie";
import { getApiUrl } from "@/lib/env";

async function parseUpstreamPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse> {
  const token = await getAuthToken();
  if (!token) {
    return NextResponse.json(
      {
        statusCode: 401,
        error: "Unauthorized",
        message: "Sesión no iniciada.",
      },
      { status: 401 },
    );
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(`${getApiUrl()}/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      {
        statusCode: 502,
        error: "Bad Gateway",
        message: "No fue posible conectar con el servicio de autenticación.",
      },
      { status: 502 },
    );
  }

  const payload = await parseUpstreamPayload(upstreamResponse);
  const response = NextResponse.json(
    payload ?? {
      statusCode: upstreamResponse.status,
      error: "Error",
      message: "No se pudo validar la sesión actual.",
    },
    { status: upstreamResponse.status },
  );

  if (upstreamResponse.status === 401) {
    clearAuthCookie(response);
  }

  return response;
}
