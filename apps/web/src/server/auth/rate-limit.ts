/**
 * In-memory sign-in throttling, keyed by normalized email. Deliberately does
 * not read the client IP: the product must not collect observers' network
 * identifiers, and staff login is low-volume enough for one process.
 *
 * Five failures in fifteen minutes lock the email until the window ends.
 * Successful login clears the counter. Replace with a shared store if the web
 * app ever runs more than one instance.
 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 5;

interface Bucket {
  failures: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitState {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function checkLoginRateLimit(key: string, now: number = Date.now()): RateLimitState {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (bucket) buckets.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return {
    allowed: bucket.failures < LOGIN_MAX_FAILURES,
    retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
  };
}

export function recordLoginFailure(key: string, now: number = Date.now()): void {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { failures: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  bucket.failures += 1;
}

export function clearLoginFailures(key: string): void {
  buckets.delete(key);
}

/** Tests only: forget every bucket. */
export function resetLoginRateLimits(): void {
  buckets.clear();
}
