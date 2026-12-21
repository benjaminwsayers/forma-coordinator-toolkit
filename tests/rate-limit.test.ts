import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ADMIN_READ_LIMIT_PER_MINUTE,
  ADMIN_READ_SAFE_LIMIT_PER_MINUTE,
  SlidingWindowRateLimiter,
  mapPool,
} from "../src/core/rate-limit.js";

describe("Admin read rate limiter", () => {
  it("stays under the published 600 GET/min Admin read limit", () => {
    assert.equal(ADMIN_READ_LIMIT_PER_MINUTE, 600);
    assert.ok(ADMIN_READ_SAFE_LIMIT_PER_MINUTE < ADMIN_READ_LIMIT_PER_MINUTE);
  });

  it("waits when the sliding window is full", async () => {
    let now = 0;
    const waits: number[] = [];
    const limiter = new SlidingWindowRateLimiter({
      maxRequests: 2,
      windowMs: 100,
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });

    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    assert.equal(waits.length, 1);
    assert.ok((waits[0] ?? 0) >= 100);
  });

  it("maps items with bounded concurrency", async () => {
    let active = 0;
    let maxActive = 0;
    const values = await mapPool([1, 2, 3, 4, 5], 2, async (value) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      active -= 1;
      return value * 2;
    });
    assert.deepEqual(values, [2, 4, 6, 8, 10]);
    assert.ok(maxActive <= 2);
  });
});
