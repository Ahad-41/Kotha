import { NextResponse } from "next/server";
import { BACKEND_API_URL, forwardBackendError, setRefreshCookie } from "@/lib/auth-cookie";

export async function POST(request: Request) {
  const body = await request.json();

  const backendResponse = await fetch(`${BACKEND_API_URL}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!backendResponse.ok) {
    return forwardBackendError(backendResponse);
  }

  const { user, accessToken, refreshToken } = await backendResponse.json();

  const response = NextResponse.json({ user, accessToken }, { status: 201 });
  setRefreshCookie(response, refreshToken);
  return response;
}
