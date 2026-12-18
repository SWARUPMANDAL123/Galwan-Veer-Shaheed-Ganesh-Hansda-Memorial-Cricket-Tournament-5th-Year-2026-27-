/**
 * In-process sliding-window rate limiter.
 *
 * Used to protect the login endpoint against brute-force attacks.
 *
 * Vercel deploys Next.js as separate serverless function instances, so this
 * in-process store applies per-instance. For a heavily scaled deployment,
 * replace the Map with a Redis INCR + EXPIRE call. For the typical scale of a
 * cricket tournament management app, per-instance limiting is sufficient: an
 * attacker would need to hit the same instance every time to bypass it, which
 * is not how random round-robin routing works.
 *
 * Keys: "login:<normalised-email>" or "login-ip:<ip>"
 * Window: 15 minutes
 * Limit: 10 attempts per key per window
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const store = new Map<string, Bucket>();

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 10;

/** Prune expired buckets to prevent unbounded memory growth. */
function prune() {
  const now = Date.now();
  for (const [key, bucket] of store) {
    if (now >= bucket.resetAt) store.delete(key);
  }
}

/**
 * Record one attempt for `key`.
 * Returns `{ allowed: true }` if the attempt is within the limit, or
 * `{ allowed: false, retryAfterSeconds: number }` when the limit is exceeded.
 */
export function checkRateLimit(key: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();

  // Prune occasionally (every ~100 calls on average)
  if (Math.random() < 0.01) prune();

  const bucket = store.get(key);
  if (!bucket || now >= bucket.resetAt) {
    // New window
    store.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true };
  }

  bucket.count += 1;
  if (bucket.count > MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }
  return { allowed: true };
}

/**
 * Reset the counter for `key` (call after a successful login so a legitimate
 * user is not locked out if they mistyped their password a few times first).
 */
export function resetRateLimit(key: string) {
  store.delete(key);
}
