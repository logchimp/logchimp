import { afterEach, describe, expect, it, vi } from "vitest";

import logger from "../../utils/logger";
import { fixedWindow, slidingWindow, tokenBucket } from "./algorithms";
import { ms } from "./duration";
import { RateLimiter } from "./limiter";
import { MemoryRateLimitStore } from "./store";
import type { RateLimitScript, RateLimitStore } from "./types";

const MINUTE = 60_000;

describe("ms", () => {
  it("parses human readable durations", () => {
    expect(ms("10 s")).toBe(10_000);
    expect(ms("1m")).toBe(60_000);
    expect(ms("2 h")).toBe(2 * 60 * 60 * 1000);
    expect(ms(500)).toBe(500);
  });

  it("rejects invalid durations", () => {
    // @ts-expect-error testing invalid input
    expect(() => ms("10 minutes")).toThrow();
    expect(() => ms(0)).toThrow();
  });

  it("parses fractional durations", () => {
    expect(ms("1.5 h")).toBe(5_400_000);
    expect(ms("0.5 m")).toBe(30_000);
    expect(ms("1.5 s")).toBe(1_500);
  });

  it("parses ms, day, and week units", () => {
    expect(ms("500 ms")).toBe(500);
    expect(ms("1ms")).toBe(1);
    expect(ms("1 d")).toBe(86_400_000);
    expect(ms("2 d")).toBe(172_800_000);
    expect(ms("1 w")).toBe(604_800_000);
    expect(ms("2 w")).toBe(1_209_600_000);
  });

  it("accepts integer numbers and rounds fractional numbers", () => {
    expect(ms(1)).toBe(1);
    expect(ms(1.6)).toBe(2);
    expect(ms(1.4)).toBe(1);
  });

  it("rejects zero, negative, NaN, and infinite numbers", () => {
    expect(() => ms(0)).toThrow();
    expect(() => ms(-1)).toThrow();
    expect(() => ms(-500)).toThrow();
    expect(() => ms(Number.NaN)).toThrow();
    expect(() => ms(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => ms(Number.NEGATIVE_INFINITY)).toThrow();
  });

  it("rejects uppercase units, a unit without a number, and an empty string", () => {
    // @ts-expect-error testing invalid input
    expect(() => ms("1M")).toThrow();
    // @ts-expect-error testing invalid input
    expect(() => ms("1 H")).toThrow();
    // @ts-expect-error testing invalid input
    expect(() => ms("h")).toThrow();
    // @ts-expect-error testing invalid input
    expect(() => ms("ms")).toThrow();
    // @ts-expect-error testing invalid input
    expect(() => ms("")).toThrow();
  });
});

describe("fixedWindow", () => {
  it("allows exactly `tokens` requests per window", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = fixedWindow(2, "1 m");
    const now = 2 * MINUTE;

    const first = await limiter.consume(store, "user:1", { now });
    expect(first).toMatchObject({ success: true, remaining: 1, limit: 2 });
    expect(first.reset).toBe(3 * MINUTE);

    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 0,
    });

    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: false,
      remaining: 0,
    });

    // A new window starts with a fresh counter.
    expect(
      await limiter.consume(store, "user:1", { now: 3 * MINUTE }),
    ).toMatchObject({ success: true, remaining: 1 });
  });

  it("consumes the given rate", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = fixedWindow(10, "1 m");
    const now = MINUTE;

    const result = await limiter.consume(store, "user:1", { now, rate: 10 });
    expect(result).toMatchObject({ success: true, remaining: 0 });

    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: false,
    });
  });

  it("reports remaining tokens and resets state", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = fixedWindow(5, "1 m");
    const now = MINUTE;

    await limiter.consume(store, "user:1", { now, rate: 2 });

    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 3,
      limit: 5,
      reset: 2 * MINUTE,
    });

    await limiter.reset(store, "user:1");
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 5,
    });
  });
});

describe("slidingWindow", () => {
  it("weights requests from the previous window", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = slidingWindow(3, "1 m");

    // Fill the window that starts at t=60s.
    for (let i = 0; i < 3; i += 1) {
      const result = await limiter.consume(store, "user:1", {
        now: 90_000,
      });
      expect(result.success).toBe(true);
    }

    // At t=120s the previous window still has full weight.
    expect(
      await limiter.consume(store, "user:1", { now: 120_000 }),
    ).toMatchObject({ success: false });

    // At t=150s (halfway through) only half of the previous window counts,
    // so two requests may pass.
    expect(
      await limiter.consume(store, "user:1", { now: 150_000 }),
    ).toMatchObject({ success: true });
    expect(
      await limiter.consume(store, "user:1", { now: 150_000 }),
    ).toMatchObject({ success: true });
    expect(
      await limiter.consume(store, "user:1", { now: 150_000 }),
    ).toMatchObject({ success: false });
  });

  it("peeks at a fresh identifier without consuming", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = slidingWindow(3, "1 m");
    const now = MINUTE;

    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 3,
      limit: 3,
      reset: 2 * MINUTE,
    });
    // Peeking again must not consume anything.
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 3,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 2,
    });
  });

  it("peek reflects consumed tokens, weighted from the previous window", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = slidingWindow(3, "1 m");

    await limiter.consume(store, "user:1", { now: MINUTE });
    expect(await limiter.peek(store, "user:1", { now: MINUTE })).toMatchObject({
      remaining: 2,
      limit: 3,
    });
    await limiter.consume(store, "user:1", { now: MINUTE });
    expect(await limiter.peek(store, "user:1", { now: MINUTE })).toMatchObject({
      remaining: 1,
    });

    // Halfway into the next window the two previous-window requests only
    // carry half weight: floor(0.5 * 2) = 1, so two tokens remain.
    expect(await limiter.peek(store, "user:1", { now: 150_000 })).toMatchObject(
      {
        remaining: 2,
        limit: 3,
        reset: 3 * MINUTE,
      },
    );
  });

  it("reset restores the full allowance", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = slidingWindow(3, "1 m");
    const now = MINUTE;

    for (let i = 0; i < 3; i += 1) {
      expect((await limiter.consume(store, "user:1", { now })).success).toBe(
        true,
      );
    }
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: false,
    });
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 0,
    });

    await limiter.reset(store, "user:1");
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 3,
      limit: 3,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 2,
    });
  });
});

describe("tokenBucket", () => {
  it("refills gradually and allows bursts up to maxTokens", async () => {
    const store = new MemoryRateLimitStore();
    // 2 tokens per minute, burst up to 2.
    const limiter = tokenBucket(2, "1 m", 2);
    const now = 2 * MINUTE;

    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 1,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 0,
    });

    const rejected = await limiter.consume(store, "user:1", { now });
    expect(rejected.success).toBe(false);
    expect(rejected.reset).toBe(3 * MINUTE);

    // One minute later the bucket is full again.
    expect(
      await limiter.consume(store, "user:1", { now: 3 * MINUTE }),
    ).toMatchObject({ success: true, remaining: 1 });
  });

  it("refunds tokens with a negative rate", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = tokenBucket(1, "1 m", 5);

    await limiter.consume(store, "user:1", { now: MINUTE });
    const result = await limiter.consume(store, "user:1", {
      now: MINUTE,
      rate: -1,
    });

    expect(result).toMatchObject({ success: true, remaining: 5 });
  });

  it("peek of a tokenBucket with no bucket returns maxTokens without consuming", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = tokenBucket(2, "1 m", 2);
    const now = 2 * MINUTE;

    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 2,
      limit: 2,
      reset: 3 * MINUTE,
    });
    // Peeking again must not create or consume anything.
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 2,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 1,
    });
  });

  it("peek reflects consumed tokens", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = tokenBucket(1, "1 m", 5);
    const now = MINUTE;

    await limiter.consume(store, "user:1", { now, rate: 2 });
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 3,
      limit: 5,
    });

    await limiter.consume(store, "user:1", { now });
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 2,
    });
  });

  it("reset restores the full allowance", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = tokenBucket(2, "1 m", 2);
    const now = 2 * MINUTE;

    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 1,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 0,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: false,
    });
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 0,
    });

    await limiter.reset(store, "user:1");
    expect(await limiter.peek(store, "user:1", { now })).toMatchObject({
      remaining: 2,
      limit: 2,
      reset: 3 * MINUTE,
    });
    expect(await limiter.consume(store, "user:1", { now })).toMatchObject({
      success: true,
      remaining: 1,
    });
  });
});

describe("MemoryRateLimitStore", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a string entry on first incrBy and then increments it", () => {
    const store = new MemoryRateLimitStore();

    expect(store.get("user:1")).toBeNull();
    expect(store.incrBy("user:1", 2)).toBe(2);
    expect(store.incrBy("user:1", 3)).toBe(5);
    expect(store.get("user:1")).toBe(5);
  });

  it("treats an expired string entry as missing after pexpire lapses", () => {
    vi.useFakeTimers();
    const store = new MemoryRateLimitStore();

    store.incrBy("user:1", 3);
    store.pexpire("user:1", 1_000);

    expect(store.get("user:1")).toBe(3);

    vi.advanceTimersByTime(999);
    expect(store.get("user:1")).toBe(3);

    vi.advanceTimersByTime(1);
    expect(store.get("user:1")).toBeNull();

    // An expired entry does not carry its old value into the next increment.
    expect(store.incrBy("user:1", 1)).toBe(1);
  });

  it("removes an expired hash entry from hgetall after pexpire lapses", () => {
    vi.useFakeTimers();
    const store = new MemoryRateLimitStore();

    store.hset("user:1", { tokens: 2, refilledAt: 1_000 });
    store.pexpire("user:1", 1_000);

    expect(store.hgetall("user:1")).toEqual({ tokens: 2, refilledAt: 1_000 });

    vi.advanceTimersByTime(1_000);
    expect(store.hgetall("user:1")).toEqual({});
  });

  it("deleteByPrefix removes only keys starting with the prefix", async () => {
    const store = new MemoryRateLimitStore();

    store.incrBy("user:1:counter", 5);
    store.incrBy("user:12:counter", 7);
    store.incrBy("other:1:counter", 9);
    store.hset("user:1:bucket", { tokens: 1 });
    store.hset("user:12:bucket", { tokens: 2 });

    // Callers pass a delimiter-terminated prefix ("${identifier}:"), so
    // deleting user:1 must not touch user:12.
    await store.deleteByPrefix("user:1:");

    expect(store.get("user:1:counter")).toBeNull();
    expect(store.hgetall("user:1:bucket")).toEqual({});
    expect(store.get("user:12:counter")).toBe(7);
    expect(store.hgetall("user:12:bucket")).toEqual({ tokens: 2 });
    expect(store.get("other:1:counter")).toBe(9);
  });
});

describe("RateLimiter", () => {
  it("blocks without hitting the store after a rejection", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
      prefix: "test:cache",
    });

    expect(await limiter.limit("user:1")).toMatchObject({ success: true });

    const rejected = await limiter.limit("user:1");
    expect(rejected.success).toBe(false);

    const cached = await limiter.limit("user:1");
    expect(cached).toMatchObject({ success: false, reason: "cacheBlock" });

    await limiter.resetUsedTokens("user:1");
    expect(await limiter.limit("user:1")).toMatchObject({ success: true });
  });

  it("isolates identifiers", async () => {
    const store = new MemoryRateLimitStore();
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
    });

    expect(await limiter.limit("user:1")).toMatchObject({ success: true });
    expect(await limiter.limit("user:1")).toMatchObject({ success: false });
    expect(await limiter.limit("user:2")).toMatchObject({ success: true });
  });

  it("re-throws store errors when failOpen is false", async () => {
    const store: RateLimitStore = {
      kind: "memory",
      evalScript: async () => {
        throw new Error("store down");
      },
      delete: async () => {},
      deleteByPrefix: async () => {},
    };
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
      failOpen: false,
    });

    await expect(limiter.limit("user:1")).rejects.toThrow("store down");
  });

  it("allows the request with reason error when the store throws and failOpen defaults to true", async () => {
    const store: RateLimitStore = {
      kind: "memory",
      evalScript: async () => {
        throw new Error("store down");
      },
      delete: async () => {},
      deleteByPrefix: async () => {},
    };
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => logger);
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
    });

    try {
      await expect(limiter.limit("user:1")).resolves.toMatchObject({
        success: true,
        reason: "error",
      });
      expect(errorSpy).toHaveBeenCalledWith({
        message: "rate limit store failed, allowing request",
        error: expect.any(Error),
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("allows the request with reason timeout when the store never resolves", async () => {
    const store: RateLimitStore = {
      kind: "memory",
      evalScript: () => new Promise<never>(() => {}),
      delete: async () => {},
      deleteByPrefix: async () => {},
    };
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
      timeout: 10,
      failOpen: true,
    });

    await expect(limiter.limit("user:1")).resolves.toMatchObject({
      success: true,
      reason: "timeout",
    });
  });

  it("bypasses the cacheBlock fast path when cache is false", async () => {
    const inner = new MemoryRateLimitStore();
    let evalScriptCalls = 0;
    const store: RateLimitStore = {
      kind: "memory",
      evalScript: async <T>(
        script: RateLimitScript,
        keys: string[],
        args: Array<string | number>,
      ): Promise<T> => {
        evalScriptCalls += 1;
        return inner.evalScript<T>(script, keys, args);
      },
      delete: (...keys: string[]) => inner.delete(...keys),
      deleteByPrefix: (prefix: string) => inner.deleteByPrefix(prefix),
    };
    const limiter = new RateLimiter({
      limiter: fixedWindow(1, "1 h"),
      store,
      cache: false,
    });

    expect(await limiter.limit("user:1")).toMatchObject({ success: true });
    expect(await limiter.limit("user:1")).toMatchObject({ success: false });
    expect(evalScriptCalls).toBe(2);

    // Without a cache the rejected identifier must hit the store again
    // instead of being short-circuited as a cacheBlock.
    const again = await limiter.limit("user:1");
    expect(again).toMatchObject({ success: false });
    expect(again.reason).not.toBe("cacheBlock");
    expect(evalScriptCalls).toBe(3);
  });

  it("throws for a non-integer rate", async () => {
    const limiter = new RateLimiter({
      limiter: fixedWindow(2, "1 h"),
      store: new MemoryRateLimitStore(),
    });

    await expect(limiter.limit("user:1", { rate: 1.5 })).rejects.toThrow(
      /rate must be an integer/,
    );
  });

  it("does not consume tokens via getRemaining", async () => {
    const limiter = new RateLimiter({
      limiter: fixedWindow(2, "1 h"),
      store: new MemoryRateLimitStore(),
    });

    expect(await limiter.getRemaining("user:1")).toMatchObject({
      remaining: 2,
      limit: 2,
    });
    expect(await limiter.getRemaining("user:1")).toMatchObject({
      remaining: 2,
    });

    expect(await limiter.limit("user:1")).toMatchObject({
      success: true,
      remaining: 1,
    });
    expect(await limiter.getRemaining("user:1")).toMatchObject({
      remaining: 1,
    });
    expect(await limiter.getRemaining("user:1")).toMatchObject({
      remaining: 1,
    });

    expect(await limiter.limit("user:1")).toMatchObject({
      success: true,
      remaining: 0,
    });
    expect(await limiter.getRemaining("user:1")).toMatchObject({
      remaining: 0,
    });
    expect(await limiter.limit("user:1")).toMatchObject({ success: false });
  });
});
