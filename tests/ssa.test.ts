import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  createSsaAssertion,
  inspectSsaConfig,
  requestSsaAccessToken,
} from "../src/core/auth/ssa.js";
import { APS_TOKEN_URL } from "../src/core/config.js";
import { AuthError } from "../src/core/errors.js";
import { containsSecretMaterial } from "../src/core/redact.js";
import { createMockFetch, createTestConfig, fakeJwt, jsonResponse } from "./helpers.js";

describe("SSA scaffolding", () => {
  it("reports missing SSA settings without treating them as required for login", () => {
    const status = inspectSsaConfig(createTestConfig());
    assert.equal(status.configured, false);
    assert.ok(status.missing.includes("APS_SSA_ID"));
  });

  it("creates an RS256 assertion and exchanges it for an SSA access token", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-ssa-"));
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const keyPath = join(formaHome, "ssa-private.pem");
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    writeFileSync(keyPath, pem, { mode: 0o600 });

    const config = createTestConfig({
      formaHome,
      ssa: {
        accountId: "ssa-example-0001",
        keyId: "kid-example-0001",
        privateKeyPath: keyPath,
      },
    });

    const assertion = createSsaAssertion({
      clientId: config.clientId,
      clientSecret: config.clientSecret ?? "",
      accountId: "ssa-example-0001",
      keyId: "kid-example-0001",
      privateKeyPem: pem,
      scopes: config.scopes.split(" "),
    });
    const [headerPart, payloadPart] = assertion.split(".");
    const header = JSON.parse(Buffer.from(headerPart ?? "", "base64url").toString("utf8")) as {
      alg: string;
      kid: string;
    };
    const payload = JSON.parse(Buffer.from(payloadPart ?? "", "base64url").toString("utf8")) as {
      iss: string;
      sub: string;
      aud: string;
      scope: string[];
    };
    assert.equal(header.alg, "RS256");
    assert.equal(header.kid, "kid-example-0001");
    assert.equal(payload.iss, config.clientId);
    assert.equal(payload.sub, "ssa-example-0001");
    assert.equal(payload.aud, APS_TOKEN_URL);
    assert.deepEqual(payload.scope, ["data:read", "account:read", "user-profile:read"]);

    const accessToken = fakeJwt({
      userid: "ssa-example-0001",
      scope: config.scopes,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const tokens = await requestSsaAccessToken(
      config,
      createMockFetch((url, init) => {
        assert.equal(url, APS_TOKEN_URL);
        assert.match(String(init?.body), /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer/);
        return jsonResponse({
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: 3599,
        });
      }),
    );

    assert.equal(tokens.authKind, "ssa");
    assert.equal(tokens.accessToken, accessToken);
  });

  it("does not leak the private key or assertion when SSA exchange fails", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-ssa-fail-"));
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const keyPath = join(formaHome, "ssa-private.pem");
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    writeFileSync(keyPath, pem, { mode: 0o600 });
    const config = createTestConfig({
      formaHome,
      ssa: {
        accountId: "ssa-example-0001",
        keyId: "kid-example-0001",
        privateKeyPath: keyPath,
      },
    });

    await assert.rejects(
      () =>
        requestSsaAccessToken(
          config,
          createMockFetch(() => jsonResponse({ error: "invalid_assertion" }, 400)),
        ),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(containsSecretMaterial(error.message, [pem, config.clientSecret ?? ""]), false);
        return true;
      },
    );
  });
});
