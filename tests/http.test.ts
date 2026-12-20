import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
});
