import { NextRequest, NextResponse } from "next/server";
import { passwordsMatch, readAdminToken, signAdminToken } from "./ids";

export const ADMIN_COOKIE = "stlwkr_admin";

const failures = new Map<string, { count: number; since: number }>();

export function adminPassword(): string | null {
  const password = process.env.ADMIN_PASSWORD?.trim() ?? "";
  return password.length >= 8 ? password : null;
}

export function adminFromRequest(request: NextRequest): boolean {
  const password = adminPassword();
  if (!password) return false;
  const token = request.cookies.get(ADMIN_COOKIE)?.value ?? "";
  return readAdminToken(token, password);
}

export function requireAdmin(request: NextRequest) {
  if (!adminPassword()) {
    return NextResponse.json({ error: "Set ADMIN_PASSWORD (8+ characters) before opening the shop desk." }, { status: 503 });
  }
  if (!adminFromRequest(request)) {
    return NextResponse.json({ error: "Sign in to the shop desk." }, { status: 401 });
  }
  return null;
}

export function loginAdmin(request: NextRequest, password: string): NextResponse {
  const expected = adminPassword();
  if (!expected) {
    return NextResponse.json({ error: "Set ADMIN_PASSWORD (8+ characters) before opening the shop desk." }, { status: 503 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const row = failures.get(ip);
  if (row && now - row.since < 10 * 60 * 1000 && row.count >= 8) {
    return NextResponse.json({ error: "Too many sign-in attempts. Wait a few minutes." }, { status: 429 });
  }
  if (!passwordsMatch(password, expected)) {
    const current = row && now - row.since < 10 * 60 * 1000 ? row : { count: 0, since: now };
    current.count += 1;
    failures.set(ip, current);
    return NextResponse.json({ error: "That password doesn't match." }, { status: 401 });
  }
  failures.delete(ip);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, signAdminToken(expected, now + 1000 * 60 * 60 * 24 * 14), {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}
