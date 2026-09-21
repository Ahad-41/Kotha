import { NextResponse } from "next/server";

export const REFRESH_COOKIE_NAME = "kotha_rt";
const REFRESH_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // matches REFRESH_TOKEN_TTL_DAYS=30 default

export const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

/** Sets the refresh token as an httpOnly cookie — never exposed to client JS. */
export function setRefreshCookie(response: NextResponse, refreshToken: string): void {
  const isSecure =
    process.env.NODE_ENV === "production" &&
    (process.env.NEXT_PUBLIC_API_URL?.startsWith("https://") ?? false);
  response.cookies.set({
    name: REFRESH_COOKIE_NAME,
    value: refreshToken,
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearRefreshCookie(response: NextResponse): void {
  response.cookies.delete(REFRESH_COOKIE_NAME);
}

export interface BackendErrorBody {
  error?: { code?: string; message?: string; details?: unknown[] };
}

/** Forwards the backend's own {error:{code,message,details}} body and status untouched. */
export async function forwardBackendError(backendResponse: Response): Promise<NextResponse> {
  const body = (await backendResponse.json().catch(() => null)) as BackendErrorBody | null;
  return NextResponse.json(
    body ?? { error: { code: "UNKNOWN", message: "Request failed", details: [] } },
    { status: backendResponse.status },
  );
}
