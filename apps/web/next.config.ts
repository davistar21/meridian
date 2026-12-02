import type { NextConfig } from "next";

/**
 * Refuse to build or serve production with local API mocks on, so fake data
 * can't ship by accident. A staging or demo deploy that knowingly needs them
 * sets ALLOW_MOCKS_IN_PRODUCTION=true (mocked panels still show the outline).
 */
const apiMocks = process.env.NEXT_PUBLIC_API_MOCKS;
if (
  process.env.NODE_ENV === "production" &&
  apiMocks &&
  apiMocks !== "none" &&
  process.env.ALLOW_MOCKS_IN_PRODUCTION !== "true"
) {
  throw new Error(
    `NEXT_PUBLIC_API_MOCKS="${apiMocks}" is set for a production build. ` +
      "Unset it, or set ALLOW_MOCKS_IN_PRODUCTION=true for a staging or demo deploy.",
  );
}

/**
 * Security headers for every response. The nonce-based Content-Security-Policy
 * is added per request in src/proxy.ts.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value: [
      "camera=(self)",
      "microphone=(self)",
      "geolocation=(self)",
      "accelerometer=(self)",
      "gyroscope=(self)",
      "magnetometer=()",
      "payment=()",
      "usb=()",
      "interest-cohort=()",
    ].join(", "),
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  transpilePackages: ["@meridian/core"],
  serverExternalPackages: ["pino"],
  // Off on purpose: a nonce-based CSP needs every page rendered per request,
  // and Cache Components' prerendered shells can't carry a per-request nonce.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
