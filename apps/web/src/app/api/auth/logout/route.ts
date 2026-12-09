import { NextResponse } from "next/server";
import { clearAuthCookie, getAuthToken } from "@/lib/auth-cookie";
import { getApiUrl } from "@/lib/env";

export async function POST(): Promise<NextResponse> {
  const token = await getAuthToken();

  if (token) {
    try {
      await fetch(`${getApiUrl()}/auth/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
    } catch {
      // Cookie clearing must still succeed even if the upstream API is unreachable.
    }
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearAuthCookie(response);
  return response;
}
