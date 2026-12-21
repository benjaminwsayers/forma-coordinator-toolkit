import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ApsForbiddenError,
  ApsRateLimitError,
  ApsUnauthorizedError,
} from "../src/core/errors.js";
import { ApsHttpClient, retryAfterMs } from "../src/core/http.js";
import { createSafetyGuard } from "../src/core/safety.js";
import { createMockFetch, jsonResponse, readFixture } from "./helpers.js";

describe("APS HTTP client", () => {
  it("retries 429 responses using Retry-After", async () => {
    let calls = 0;
    const waits: number[] = [];
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      sleep: async (ms) => {
        waits.push(ms);
      },
      fetchImpl: createMockFetch(() => {
        calls += 1;
        if (calls === 1) {
          return jsonResponse({ message: "slow down" }, 429, { "Retry-After": "2" });
        }
        return jsonResponse({ ok: true });
      }),
    });

    const result = await client.get<{ ok: boolean }>("/project/v1/hubs");
    assert.equal(result.ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(waits, [2000]);
  });

  it("follows JSON:API pagination", async () => {
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      fetchImpl: createMockFetch((url) => {
        if (url.includes("page=1")) {
          return jsonResponse(readFixture("hubs-page-2.json"));
        }
        return jsonResponse(readFixture("hubs-page-1.json"));
      }),
    });

    const hubs = await client.getJsonApiPages<{ id: string }>("/project/v1/hubs");
    assert.deepEqual(
      hubs.map((hub) => hub.id),
      ["b.hub-example-0001", "b.hub-example-0002"],
    );
  });

  it("follows offset pagination", async () => {
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      fetchImpl: createMockFetch((url) => {
        const parsed = new URL(url);
        const offset = parsed.searchParams.get("offset");
        if (offset === "1") {
          return jsonResponse({
            pagination: { limit: 1, offset: 1, totalResults: 2 },
            results: [{ id: "user-2" }],
          });
        }
        return jsonResponse({
          pagination: {
            limit: 1,
            offset: 0,
            totalResults: 2,
            nextUrl: "https://example.test/next",
          },
          results: [{ id: "user-1" }],
        });
      }),
    });

    const users = await client.getOffsetPages<{ id: string }>(
      "/construction/admin/v1/projects/example/users",
      {},
      1,
    );
    assert.deepEqual(
      users.map((user) => user.id),
      ["user-1", "user-2"],
    );
  });

  it("parses Retry-After seconds", () => {
    assert.equal(retryAfterMs("3", 0), 3000);
  });

  it("uses exponential back-off when Retry-After is absent", async () => {
    let calls = 0;
    const waits: number[] = [];
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      sleep: async (ms) => {
        waits.push(ms);
      },
      fetchImpl: createMockFetch(() => {
        calls += 1;
        if (calls < 3) {
          return jsonResponse({ message: "slow down" }, 429);
        }
        return jsonResponse({ ok: true });
      }),
    });

    const result = await client.get<{ ok: boolean }>("/project/v1/hubs");
    assert.equal(result.ok, true);
    assert.deepEqual(waits, [500, 1000]);
  });

  it("sends Region and x-ads-region headers when a region is configured", async () => {
    let seen: Headers | undefined;
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      region: "EMEA",
      fetchImpl: createMockFetch((_url, init) => {
        seen = new Headers(init?.headers);
        return jsonResponse({ data: [] });
      }),
    });

    await client.get("/project/v1/hubs");
    assert.equal(seen?.get("Region"), "EMEA");
    assert.equal(seen?.get("x-ads-region"), "EMEA");
  });

  it("throws typed errors for 401, 403, and exhausted 429 retries", async () => {
    const unauthorized = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      fetchImpl: createMockFetch(() => jsonResponse({ message: "nope" }, 401)),
    });
    await assert.rejects(
      () => unauthorized.get("/project/v1/hubs"),
      (error: unknown) => error instanceof ApsUnauthorizedError,
    );

    const forbidden = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      fetchImpl: createMockFetch(() => jsonResponse({ message: "denied" }, 403)),
    });
    await assert.rejects(
      () => forbidden.get("/project/v1/hubs"),
      (error: unknown) => error instanceof ApsForbiddenError,
    );

    const limited = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      maxRetries: 1,
      sleep: async () => undefined,
      fetchImpl: createMockFetch(() =>
        jsonResponse({ message: "Bearer secret-token-value" }, 429, {
          "Retry-After": "1",
        }),
      ),
    });
    await assert.rejects(
      () => limited.get("/project/v1/hubs"),
      (error: unknown) => {
        assert.ok(error instanceof ApsRateLimitError);
        assert.equal(error.message.includes("secret-token-value"), false);
        return true;
      },
    );
  });
});
