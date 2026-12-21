import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { saveTokens } from "../src/core/auth/token-store.js";
import { containsSecretMaterial } from "../src/core/redact.js";
import { getAuthStatus, whoami } from "../src/tools/auth.js";
import {
  createMockFetch,
  createTestContext,
  fakeJwt,
  jsonResponse,
  readFixture,
} from "./helpers.js";

describe("whoami and auth status", () => {
  it("returns identity, token kind, scopes, and expiry without raw tokens", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-whoami-"));
    const accessToken = fakeJwt({
      userid: "user-example-0001",
      client_id: "example-client-id",
      scope: ["data:read", "account:read", "user-profile:read"],
      exp: Math.floor(Date.now() / 1000) + 1800,
    });
    const refreshToken = "refresh-example-token";
    saveTokens(formaHome, {
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresAt: Date.now() + 1_800_000,
      scope: "data:read account:read user-profile:read",
      obtainedAt: Date.now(),
      authKind: "3-legged",
    });

    const context = createTestContext(
      createMockFetch((url) => {
        if (url.includes("/userinfo")) {
          return jsonResponse(readFixture("userinfo.json"));
        }
        return jsonResponse({ message: `unhandled ${url}` }, 404);
      }),
      { formaHome },
    );

    const status = getAuthStatus(context.config);
    const result = await whoami(context);
    const serialized = JSON.stringify({ status, result });

    assert.equal(result.loggedIn, true);
    assert.equal(result.user?.email, "alex.coordinator@example.com");
    assert.equal(result.user?.name, "Alex Coordinator");
    assert.equal(result.tokenKind, "3-legged");
    assert.equal(result.tokenType, "Bearer");
    assert.deepEqual(result.scopes, [
      "data:read",
      "account:read",
      "user-profile:read",
    ]);
    assert.ok(result.expiresAt);
    assert.equal(
      containsSecretMaterial(serialized, [accessToken, refreshToken]),
      false,
    );
    assert.equal(serialized.includes("accessToken"), false);
    assert.equal(serialized.includes("refreshToken"), false);
  });

  it("reports a signed-out status without calling APS", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-whoami-out-"));
    const context = createTestContext(
      createMockFetch(() => {
        throw new Error("whoami should not call APS when logged out");
      }),
      { formaHome },
    );
    const result = await whoami(context);
    assert.equal(result.loggedIn, false);
    assert.equal(result.profile, undefined);
  });
});
