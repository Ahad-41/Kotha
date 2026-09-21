import { NextRequest, NextResponse } from "next/server";
import { BACKEND_API_URL, REFRESH_COOKIE_NAME, clearRefreshCookie } from "@/lib/auth-cookie";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  const authorization = request.headers.get("authorization");

  if (refreshToken) {
    await fetch(`${BACKEND_API_URL}/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => {
      // best-effort: still clear the local cookie even if the backend call fails
    });
  }

  const response = NextResponse.json({ ok: true });
  clearRefreshCookie(response);
  return response;
}
