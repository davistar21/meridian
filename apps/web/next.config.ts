import type { NextConfig } from "next";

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
  // No floating Next.js badge over the app in development (it shows in demos).
  devIndicators: false,
  output: "standalone",
  poweredByHeader: false,
  transpilePackages: ["@meridian/core", "@meridian/verifier"],
  serverExternalPackages: ["pino", "pdfkit"],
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
