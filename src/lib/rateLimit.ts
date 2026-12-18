interface RateBucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;
const MAX_BUCKETS = 1_000;

const globalBuckets = globalThis as typeof globalThis & {
  __santaRateBuckets?: Map<string, RateBucket>;
};

const buckets = (globalBuckets.__santaRateBuckets ??= new Map<string, RateBucket>());

/** Extrae una IP confiable de las cabeceras del proxy o devuelve un respaldo local. */
export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

/** Aplica una ventana deslizante fija de 60 segundos por clave e IP. */
export function checkRateLimit(
  key: string,
  maxPerMinute: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();

  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= maxPerMinute) {
    const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
