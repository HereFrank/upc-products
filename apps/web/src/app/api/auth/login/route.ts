import { NextResponse, type NextRequest } from "next/server";
import { setAuthCookie } from "@/lib/auth-cookie";
import { getApiUrl } from "@/lib/env";
import type { AuthUser } from "@/lib/types";

interface LoginRequestBody {
  email?: unknown;
  password?: unknown;
}

interface UpstreamLoginResponse {
  accessToken?: unknown;
  user?: AuthUser;
}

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

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: LoginRequestBody;
  try {
    body = (await request.json()) as LoginRequestBody;
  } catch {
    return NextResponse.json(
      {
        statusCode: 400,
        error: "Bad Request",
        message: "El cuerpo de la solicitud debe ser JSON válido.",
      },
      { status: 400 },
    );
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      {
        statusCode: 400,
        error: "Bad Request",
        message: "Debes ingresar correo electrónico y contraseña.",
      },
      { status: 400 },
    );
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(`${getApiUrl()}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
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

  const upstreamPayload = await parseUpstreamPayload(upstreamResponse);

  if (!upstreamResponse.ok) {
    return NextResponse.json(
      upstreamPayload ?? {
        statusCode: upstreamResponse.status,
        error: "Unauthorized",
        message: "Credenciales inválidas.",
      },
      { status: upstreamResponse.status },
    );
  }

  const data = upstreamPayload as UpstreamLoginResponse | null;
  const accessToken =
    data && typeof data.accessToken === "string" ? data.accessToken : "";
  const user = data?.user;

  if (!accessToken || !user) {
    return NextResponse.json(
      {
        statusCode: 502,
        error: "Bad Gateway",
        message: "Respuesta inesperada del servicio de autenticación.",
      },
      { status: 502 },
    );
  }

  const response = NextResponse.json({ user }, { status: 200 });
  setAuthCookie(response, accessToken);
  return response;
}
