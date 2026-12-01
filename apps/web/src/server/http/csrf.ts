import { forbidden } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for state-changing staff endpoints. Browsers attach `Origin`
 * to cross-site POST/PATCH/DELETE requests; if it is present it must match the
 * request's own origin. `Sec-Fetch-Site` is a second signal where available.
 *
 * Requests without either header (curl, integration tests, server-to-server)
 * are allowed: CSRF is a browser-credential problem, and the session cookie is
 * SameSite=Lax anyway.
 */
export function assertSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method)) return;

  const origin = req.headers.get("origin");
  if (origin !== null) {
    let originValue: string;
    try {
      originValue = new URL(origin).origin;
    } catch {
      throw forbidden();
    }
    if (originValue !== new URL(req.url).origin) throw forbidden();
  }

  const site = req.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") throw forbidden();
}
