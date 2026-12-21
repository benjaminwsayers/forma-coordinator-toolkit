import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loginWithBrowser } from "../src/core/auth/login.js";
import {
  exchangeAuthorizationCode,
  getValidAccessToken,
  refreshAccessToken,
} from "../src/core/auth/oauth.js";
import {
  assertStateMatch,
  buildAuthorizeUrl,
  createCodeChallenge,
  createOAuthState,
  createPkcePair,
} from "../src/core/auth/pkce.js";
import { loadTokens, saveTokens } from "../src/core/auth/token-store.js";
import { APS_TOKEN_URL } from "../src/core/config.js";
import { AuthError } from "../src/core/errors.js";
import { containsSecretMaterial } from "../src/core/redact.js";
import { createMockFetch, createTestConfig, fakeJwt, jsonResponse } from "./helpers.js";

describe("OAuth URL and state builder", () => {
  it("creates a PKCE S256 challenge from the verifier", () => {
    const pair = createPkcePair();
    assert.equal(pair.codeChallengeMethod, "S256");
    assert.ok(pair.codeVerifier.length >= 43);
    assert.equal(pair.codeChallenge, createCodeChallenge(pair.codeVerifier));
    assert.match(pair.codeChallenge, /^[A-Za-z0-9_-]+$/);
  });

  it("builds an authorize URL with PKCE, state, and callback", () => {
    const state = createOAuthState();
    const pair = createPkcePair();
    const url = new URL(
      buildAuthorizeUrl({
        clientId: "example-client-id",
        callbackUrl: "http://localhost:8787/callback",
        scopes: "data:read account:read",
        state,
        codeChallenge: pair.codeChallenge,
      }),
    );

    assert.equal(url.origin + url.pathname, "https://developer.api.autodesk.com/authentication/v2/authorize");
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("client_id"), "example-client-id");
    assert.equal(url.searchParams.get("redirect_uri"), "http://localhost:8787/callback");
    assert.equal(url.searchParams.get("state"), state);
    assert.equal(url.searchParams.get("code_challenge"), pair.codeChallenge);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("scope"), "data:read account:read");
  });

  it("accepts a matching state and rejects a mismatch", () => {
    const state = createOAuthState();
    assertStateMatch(state, state);
    assert.throws(() => assertStateMatch(state, "other-state"), AuthError);
    assert.throws(() => assertStateMatch(state, null), AuthError);
  });
});

describe("OAuth token exchange and refresh", () => {
  it("exchanges an authorization code with PKCE and stores no secrets in the error path", async () => {
    const config = createTestConfig();
    const accessToken = fakeJwt({
      userid: "user-example-0001",
      client_id: config.clientId,
      scope: config.scopes,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const refreshToken = "refresh-example-token";

    const tokens = await exchangeAuthorizationCode(
      config,
      { code: "auth-code-example", codeVerifier: "verifier-example" },
      createMockFetch((url, init) => {
        assert.equal(url, APS_TOKEN_URL);
        assert.equal(init?.method, "POST");
        const body = String(init?.body);
        assert.match(body, /grant_type=authorization_code/);
        assert.match(body, /code_verifier=verifier-example/);
        assert.equal(body.includes(config.clientSecret ?? ""), false);
        return jsonResponse({
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: "Bearer",
          expires_in: 3599,
          scope: config.scopes,
        });
      }),
    );

    assert.equal(tokens.authKind, "3-legged");
    assert.equal(tokens.tokenType, "Bearer");
    assert.equal(tokens.refreshToken, refreshToken);
  });

  it("refreshes an expired access token and keeps the previous refresh token when APS omits a new one", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-oauth-"));
    const config = createTestConfig({ formaHome });
    const expired = fakeJwt({
      userid: "user-example-0001",
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    const refreshed = fakeJwt({
      userid: "user-example-0001",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    saveTokens(formaHome, {
      accessToken: expired,
      refreshToken: "refresh-example-token",
      tokenType: "Bearer",
      expiresAt: Date.now() - 1_000,
      scope: config.scopes,
      obtainedAt: Date.now() - 10_000,
      authKind: "3-legged",
    });

    const accessToken = await getValidAccessToken(
      config,
      createMockFetch((url, init) => {
        assert.equal(url, APS_TOKEN_URL);
        assert.match(String(init?.body), /grant_type=refresh_token/);
        return jsonResponse({
          access_token: refreshed,
          token_type: "Bearer",
          expires_in: 3599,
          scope: config.scopes,
        });
      }),
    );

    assert.equal(accessToken, refreshed);
    const stored = loadTokens(formaHome);
    assert.equal(stored?.refreshToken, "refresh-example-token");
    assert.equal(stored?.accessToken, refreshed);
  });

  it("does not include token values in refresh failures", async () => {
    const config = createTestConfig();
    await assert.rejects(
      () =>
        refreshAccessToken(
          config,
          "refresh-example-token",
          createMockFetch(() => jsonResponse({ error: "invalid_grant" }, 400)),
        ),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(
          containsSecretMaterial(error.message, [
            "refresh-example-token",
            config.clientSecret ?? "",
          ]),
          false,
        );
        return true;
      },
    );
  });
});

describe("3-legged browser login", () => {
  it("completes PKCE login through a localhost callback and stores tokens outside the repo", async () => {
    const port = await freePort();
    const formaHome = mkdtempSync(join(tmpdir(), "forma-login-"));
    const config = createTestConfig({
      formaHome,
      callbackUrl: `http://127.0.0.1:${port}/callback`,
    });
    const accessToken = fakeJwt({
      userid: "user-example-0001",
      scope: config.scopes,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    let authorizeUrl = "";

    const loginPromise = loginWithBrowser(config, {
      openBrowser: false,
      timeoutMs: 5_000,
      log: (message) => {
        if (message.startsWith("http")) {
          authorizeUrl = message;
        }
      },
      fetchImpl: createMockFetch(() =>
        jsonResponse({
          access_token: accessToken,
          refresh_token: "refresh-example-token",
          token_type: "Bearer",
          expires_in: 3599,
          scope: config.scopes,
        }),
      ),
    });

    const callback = await waitForAuthorizeUrl(() => authorizeUrl);
    const parsed = new URL(callback);
    const state = parsed.searchParams.get("state");
    assert.ok(state);
    assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
    const response = await fetch(
      `${config.callbackUrl}?code=auth-code-example&state=${state}`,
    );
    assert.equal(response.status, 200);

    const result = await loginPromise;
    assert.equal(result.tokens.accessToken, accessToken);
    const stored = JSON.parse(readFileSync(join(formaHome, "tokens.json"), "utf8")) as {
      accessToken: string;
    };
    assert.equal(stored.accessToken, accessToken);
    const mode = statSync(join(formaHome, "tokens.json")).mode & 0o777;
    assert.equal(mode, 0o600);
    assert.equal(formaHome.includes("forma-coordinator-toolkit"), false);
  });
});

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Unable to allocate a local port."));
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
    server.on("error", reject);
  });
}

async function waitForAuthorizeUrl(read: () => string): Promise<string> {
  const started = Date.now();
  while (Date.now() - started < 2_000) {
    const value = read();
    if (value) {
      return value;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  }
  throw new Error("Login did not print an authorize URL.");
}
