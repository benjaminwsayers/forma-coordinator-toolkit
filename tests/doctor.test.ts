import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { saveTokens } from "../src/core/auth/token-store.js";
import { containsSecretMaterial } from "../src/core/redact.js";
import { runDoctor } from "../src/tools/doctor.js";
import {
  createMockFetch,
  createTestConfig,
  createTestContext,
  fakeJwt,
  jsonResponse,
  readFixture,
} from "./helpers.js";

function saveExampleLogin(formaHome: string): { accessToken: string; refreshToken: string } {
  const accessToken = fakeJwt({
    userid: "user-example-0001",
    client_id: "example-client-id",
    scope: "data:read account:read user-profile:read",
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
  return { accessToken, refreshToken };
}

function routeDoctor(url: string, usersFixture: string): Response {
  if (url.includes("/userinfo")) {
    return jsonResponse(readFixture("userinfo.json"));
  }
  if (url.includes("/project/v1/hubs") && !url.includes("/projects")) {
    return jsonResponse(readFixture("hubs-single.json"));
  }
  if (url.includes("/project/v1/hubs/") && url.includes("/projects")) {
    return jsonResponse(readFixture("projects.json"));
  }
  if (url.includes("/construction/admin/v1/projects/") && url.includes("/users")) {
    return jsonResponse(readFixture(usersFixture));
  }
  return jsonResponse({ message: `unhandled ${url}` }, 404);
}

describe("provisioning doctor", () => {
  it("passes when app config, login, hubs, region, and admin rights are healthy", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-doctor-pass-"));
    const secrets = saveExampleLogin(formaHome);
    const context = createTestContext(
      createMockFetch((url) => routeDoctor(url, "project-users-admin.json")),
      { formaHome, region: "EMEA" },
    );

    const report = await runDoctor(context.config, context.api);
    assert.equal(report.ok, true);
    assert.equal(check(report, "aps_app_config")?.status, "pass");
    assert.equal(check(report, "custom_integration")?.status, "pass");
    assert.equal(check(report, "region_header")?.status, "pass");
    assert.equal(check(report, "token_type")?.status, "pass");
    assert.equal(check(report, "admin_rights")?.status, "pass");
    assert.equal(
      containsSecretMaterial(JSON.stringify(report), [
        secrets.accessToken,
        secrets.refreshToken,
        context.config.clientSecret ?? "",
      ]),
      false,
    );
  });

  it("fails with remediation when the hub is not provisioned for the APS app", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-doctor-hub-"));
    saveExampleLogin(formaHome);
    const context = createTestContext(
      createMockFetch((url) => {
        if (url.includes("/userinfo")) {
          return jsonResponse(readFixture("userinfo.json"));
        }
        if (url.includes("/project/v1/hubs")) {
          return jsonResponse(readFixture("hubs-unprovisioned.json"));
        }
        return jsonResponse({ message: `unhandled ${url}` }, 404);
      }),
      { formaHome, region: "EMEA" },
    );

    const report = await runDoctor(context.config, context.api);
    const integration = check(report, "custom_integration");
    assert.equal(report.ok, false);
    assert.equal(integration?.status, "fail");
    assert.match(integration?.remediation ?? "", /Custom Integrations/);
  });

  it("fails region and admin checks with actionable fixes", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-doctor-admin-"));
    saveExampleLogin(formaHome);
    const context = createTestContext(
      createMockFetch((url) => routeDoctor(url, "project-users-member.json")),
      { formaHome, region: "US" },
    );

    const report = await runDoctor(context.config, context.api);
    assert.equal(check(report, "region_header")?.status, "fail");
    assert.match(check(report, "region_header")?.remediation ?? "", /APS_REGION=EMEA/);
    assert.equal(check(report, "admin_rights")?.status, "fail");
    assert.match(check(report, "admin_rights")?.remediation ?? "", /admin/);
  });

  it("fails local config and login checks before calling APS", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-doctor-local-"));
    const config = createTestConfig({
      clientId: "",
      formaHome,
      callbackUrl: "https://example.com/callback",
    });
    const report = await runDoctor(config, undefined);
    assert.equal(report.ok, false);
    assert.equal(check(report, "aps_app_config")?.status, "fail");
    assert.equal(check(report, "login")?.status, "fail");
    assert.equal(check(report, "custom_integration")?.status, "skip");
  });

  it("classifies a 2-legged token as a failed coordinator login", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-doctor-2leg-"));
    saveTokens(formaHome, {
      accessToken: fakeJwt({
        client_id: "example-client-id",
        scope: "data:read",
        exp: Math.floor(Date.now() / 1000) + 1800,
      }),
      refreshToken: "refresh-example-token",
      tokenType: "Bearer",
      expiresAt: Date.now() + 1_800_000,
      scope: "data:read",
      obtainedAt: Date.now(),
      authKind: "2-legged",
    });
    const context = createTestContext(
      createMockFetch((url) => routeDoctor(url, "project-users-admin.json")),
      { formaHome },
    );
    const report = await runDoctor(context.config, context.api);
    assert.equal(check(report, "token_type")?.status, "fail");
    assert.match(check(report, "token_type")?.remediation ?? "", /forma login/);
  });
});

function check(
  report: { checks: Array<{ id: string; status: string; remediation?: string }> },
  id: string,
) {
  return report.checks.find((item) => item.id === id);
}
