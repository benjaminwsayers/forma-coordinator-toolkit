import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertStateMatch,
  buildAuthorizeUrl,
  createCodeChallenge,
  createOAuthState,
  createPkcePair,
} from "../src/core/auth/pkce.js";
import { AuthError } from "../src/core/errors.js";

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
