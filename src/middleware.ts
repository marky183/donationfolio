import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySignedCookie } from "@/lib/sessionSig";

/**
 * First gate (Edge): every /api route except the login endpoints needs a validly
 * signed session cookie, else 401. Pages redirect to /login. Each route handler
 * then does the full DB-backed session + household check (lib/auth.getAuth).
 */
const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/redeem", "/api/auth/demo", "/api/auth/logout", "/api/auth/me"]);
const PUBLIC_PAGES = new Set(["/login"]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  if (isApi && PUBLIC_API.has(pathname)) return NextResponse.next();
  if (!isApi && PUBLIC_PAGES.has(pathname)) return NextResponse.next();

  const token = await verifySignedCookie(req.cookies.get(SESSION_COOKIE)?.value);
  if (token) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
