import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FormaApi } from "../src/core/aps/api.js";
import type { ToolkitConfig } from "../src/core/config.js";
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

export function createTestConfig(
  overrides: Partial<ToolkitConfig> = {},
): ToolkitConfig {
  const { ssa, ...rest } = overrides;
  return {
    clientId: "example-client-id",
    clientSecret: "example-client-secret",
    callbackUrl: "http://localhost:8787/callback",
    scopes: "data:read account:read user-profile:read",
    region: "EMEA",
    formaHome: "/tmp/forma-toolkit-test",
    allowWrites: false,
    requestTimeoutMs: 5_000,
    ...rest,
    ssa: {
      accountId: undefined,
      keyId: undefined,
      privateKeyPath: undefined,
      ...ssa,
    },
  };
}

export function createTestContext(
  fetchImpl: typeof fetch,
  configOverrides: Partial<ToolkitConfig> = {},
): ToolContext {
  const http = new ApsHttpClient({
    getAccessToken: async () => "test-access-token",
    safety: createSafetyGuard(false),
    fetchImpl,
    sleep: async () => undefined,
    region: configOverrides.region ?? "EMEA",
  });
  return {
    api: new FormaApi(http),
    config: createTestConfig(configOverrides),
  };
}

export function fakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString(
    "base64url",
  );
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}
