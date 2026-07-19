import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAMES = ["secureshare.session", "__Secure-secureshare.session"];

const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/resend-verification",
  "/api/auth",
];

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
}

/**
 * CSP stricte sans 'unsafe-inline' (PROJET.md section 6) : un nonce par
 * requête autorise uniquement les scripts/styles que Next.js injecte
 * lui-même (hydratation RSC, next/font) — reconnus automatiquement par
 * Next.js via ce même header, aucune configuration supplémentaire requise.
 * Documenté par Next.js : https://nextjs.org/docs/app/guides/content-security-policy
 */
function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

/**
 * Garde légère (edge) basée uniquement sur la présence du cookie de
 * session : ni sa signature ni la ligne Session en base ne sont vérifiées
 * ici, Prisma n'étant pas utilisable dans le runtime Edge du middleware.
 * La vérification qui fait autorité a lieu côté serveur (Node.js) via
 * `auth()` dans app/(app)/layout.tsx et dans chaque route/action sensible —
 * ce middleware n'est qu'une optimisation UX (redirection immédiate).
 *
 * Pose aussi la CSP (avec nonce par requête) sur toute réponse, y compris
 * les redirections ci-dessous.
 */
export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const authenticated = hasSessionCookie(request);

  let response: NextResponse;
  if (!authenticated && !isPublic) {
    response = NextResponse.redirect(new URL("/login", request.url));
  } else if (authenticated && (pathname === "/login" || pathname === "/register")) {
    response = NextResponse.redirect(new URL("/", request.url));
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
