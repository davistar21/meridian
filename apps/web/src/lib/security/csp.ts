export interface CspOptions {
  nonce: string;
  isDev: boolean;
  /** Blob storage origin: phones upload evidence there, staff view it from there. Empty if unset. */
  blobOrigin?: string | undefined;
}

/**
 * The Content-Security-Policy for every page. Scripts run only if they carry
 * this request's nonce; nothing loads from third parties (fonts are
 * self-hosted, there are no CDNs, analytics or map tiles).
 *
 * style-src-attr allows inline `style="..."` attributes: they can't run
 * script, and React renders them for dynamic values such as progress bars.
 * Stylesheets and <style> elements still need the nonce.
 */
export function buildCsp({ nonce, isDev, blobOrigin }: CspOptions): string {
  const connect = ["'self'", blobOrigin].filter(Boolean).join(" ");
  // Evidence media is served from blob storage by short-lived signed URLs.
  const blob = blobOrigin ? ` ${blobOrigin}` : "";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src-elem 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' blob: data:${blob}`,
    `media-src 'self' blob:${blob}`,
    "font-src 'self'",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** 128 random bits, base64. A fresh one for every request. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** Keep only scheme://host:port so a misconfigured value can't widen the policy. */
export function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}
