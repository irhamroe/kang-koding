import type express from 'express';

/**
 * Modul keamanan ringan tanpa dependensi eksternal:
 * - Security HTTP headers (anti clickjacking, MIME sniffing, XSS hardening)
 * - Anti brute-force login (berbasis IP + username agar 1 siswa salah password tidak memblokir sekelas)
 * - Rate limiting per-IP yang ramah Wi-Fi sekolah
 */

export function getClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0].split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function securityHeadersMiddleware(
  _req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

interface LoginAttemptBucket {
  failures: number;
  firstFailureAt: number;
  blockedUntil: number;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginBuckets = new Map<string, LoginAttemptBucket>();

function pruneMapIfLarge<K, V>(map: Map<K, V>, maxEntries = 2000): void {
  if (map.size <= maxEntries) return;
  let removed = 0;
  for (const key of map.keys()) {
    map.delete(key);
    removed++;
    if (removed >= 500) break;
  }
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket) return { allowed: true, retryAfterSec: 0 };

  if (bucket.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)),
    };
  }
  if (now - bucket.firstFailureAt > LOGIN_WINDOW_MS) {
    loginBuckets.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  pruneMapIfLarge(loginBuckets);
  const now = Date.now();
  const existing = loginBuckets.get(key);
  if (!existing || now - existing.firstFailureAt > LOGIN_WINDOW_MS) {
    loginBuckets.set(key, {
      failures: 1,
      firstFailureAt: now,
      blockedUntil: 0,
    });
    return;
  }
  existing.failures += 1;
  if (existing.failures >= LOGIN_MAX_FAILURES) {
    existing.blockedUntil = now + LOGIN_WINDOW_MS;
  }
}

export function clearLoginFailures(key: string): void {
  loginBuckets.delete(key);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createApiRateLimiter(maxPerMinute: number): express.RequestHandler {
  const buckets = new Map<string, RateBucket>();
  const windowMs = 60_000;

  return (req, res, next) => {
    pruneMapIfLarge(buckets);
    const ip = getClientIp(req);
    const now = Date.now();
    const existing = buckets.get(ip);

    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > maxPerMinute) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Terlalu banyak permintaan dari jaringan Anda. Coba lagi dalam ${retrySec} detik.`,
      });
      return;
    }

    next();
  };
}
