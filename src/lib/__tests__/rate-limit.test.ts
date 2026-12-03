import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  getClientIp,
  resetRateLimitStore,
} from "@/lib/rate-limit";

describe("getClientIp", () => {
  it("extracts the first IP from x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.5, 198.51.100.2",
    });
    expect(getClientIp(headers)).toBe("203.0.113.5");
  });

  it("falls back to x-real-ip and then localhost", () => {
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.9" }))).toBe(
      "198.51.100.9"
    );
    expect(getClientIp(new Headers())).toBe("127.0.0.1");
  });
});

describe("checkRateLimit", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("allows requests up to the limit and blocks the next one", () => {
    const t0 = 1_000_000;
    expect(checkRateLimit("1.1.1.1", 2, 60_000, t0)).toMatchObject({
      allowed: true,
      remaining: 1,
    });
    expect(checkRateLimit("1.1.1.1", 2, 60_000, t0 + 1000)).toMatchObject({
      allowed: true,
      remaining: 0,
    });
    const blocked = checkRateLimit("1.1.1.1", 2, 60_000, t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);
  });

  it("isolates limits per IP and resets after the window passes", () => {
    const t0 = 1_000_000;
    checkRateLimit("1.1.1.1", 1, 60_000, t0);
    expect(checkRateLimit("1.1.1.1", 1, 60_000, t0 + 500).allowed).toBe(false);
    expect(checkRateLimit("2.2.2.2", 1, 60_000, t0 + 500).allowed).toBe(true);
    expect(checkRateLimit("1.1.1.1", 1, 60_000, t0 + 61_000).allowed).toBe(true);
  });
});
