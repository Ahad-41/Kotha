import { NextRequest, NextResponse } from "next/server";
import { BACKEND_API_URL, REFRESH_COOKIE_NAME, clearRefreshCookie, forwardBackendError, setRefreshCookie } from "@/lib/auth-cookie";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "No session", details: [] } }, { status: 401 });
  }

  const backendResponse = await fetch(`${BACKEND_API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });

  if (!backendResponse.ok) {
    const errorResponse = await forwardBackendError(backendResponse);
    // Only a definitive "this token is invalid/expired/revoked" (401) means
    // the session is really gone. Anything else (429 rate-limited, 5xx) is
    // transient — clearing the cookie there would log the user out over a
    // temporary hiccup instead of letting them just retry with the same cookie.
    if (backendResponse.status === 401) {
      clearRefreshCookie(errorResponse);
    }
    return errorResponse;
  }

  const { accessToken, refreshToken: rotatedRefreshToken } = await backendResponse.json();

  const response = NextResponse.json({ accessToken });
  setRefreshCookie(response, rotatedRefreshToken);
  return response;
}
