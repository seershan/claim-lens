export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const requestLog = new Map<string, number[]>();
const MAX_TRACKED_IPS = 1000;

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  return headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

export function checkRateLimit(
  ip: string,
  limit = 10,
  windowMs = 60_000,
  now = Date.now()
): RateLimitResult {
  // Prevent unbounded memory growth on long-lived instances
  if (requestLog.size > MAX_TRACKED_IPS && !requestLog.has(ip)) {
    requestLog.clear();
  }

  const windowStart = now - windowMs;
  const recentTimestamps = (requestLog.get(ip) ?? []).filter(
    (ts) => ts > windowStart
  );

  if (recentTimestamps.length >= limit) {
    const oldestInWindow = recentTimestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestInWindow + windowMs - now) / 1000)
    );
    requestLog.set(ip, recentTimestamps);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recentTimestamps.push(now);
  requestLog.set(ip, recentTimestamps);

  return {
    allowed: true,
    remaining: Math.max(0, limit - recentTimestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStore() {
  requestLog.clear();
}
