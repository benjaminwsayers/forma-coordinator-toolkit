import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FormaApi } from "../src/core/aps/api.js";
import { ApsHttpClient } from "../src/core/http.js";
import { createSafetyGuard } from "../src/core/safety.js";
import type { ToolContext } from "../src/tools/types.js";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

export function readFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(fixturesDir, name), "utf8")) as unknown;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

export function createMockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url, init);
  }) as typeof fetch;
}

export function createTestContext(fetchImpl: typeof fetch): ToolContext {
  const http = new ApsHttpClient({
    getAccessToken: async () => "test-access-token",
    safety: createSafetyGuard(false),
    fetchImpl,
    sleep: async () => undefined,
  });
  return {
    api: new FormaApi(http),
    config: {
      clientId: "example-client-id",
      clientSecret: undefined,
      callbackUrl: "http://localhost:8787/callback",
      scopes: "data:read account:read user-profile:read",
      region: undefined,
      formaHome: "/tmp/forma-toolkit-test",
      allowWrites: false,
      requestTimeoutMs: 5_000,
    },
  };
}
