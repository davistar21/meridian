import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce, originOf } from "./lib/security/csp";

/**
 * Adds a fresh nonce and the Content-Security-Policy to every page request.
 * Next.js reads the nonce from the request's CSP header and applies it to its
 * own scripts. API routes and static files are skipped (see matcher).
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    blobOrigin: originOf(process.env.BLOB_PUBLIC_ORIGIN),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icons/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
