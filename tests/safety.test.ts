import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApsHttpClient } from "../src/core/http.js";
import { SafetyError } from "../src/core/errors.js";
import { createSafetyGuard } from "../src/core/safety.js";
import { createDryRunPlan, prepareWrite } from "../src/core/snapshot.js";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("SafetyGuard", () => {
  it("allows GET and HEAD by default", () => {
    const guard = createSafetyGuard(false);
    guard.assertRequestAllowed("GET", "/project/v1/hubs");
    guard.assertRequestAllowed("HEAD", "/project/v1/hubs");
  });

  it("blocks writes by default", () => {
    const guard = createSafetyGuard(false);
    assert.throws(
      () => guard.assertRequestAllowed("POST", "/construction/admin/v1/projects"),
      (error: unknown) => error instanceof SafetyError,
    );
    assert.throws(
      () => guard.assertRequestAllowed("PATCH", "/data/v1/projects/x"),
      (error: unknown) => error instanceof SafetyError,
    );
    assert.throws(
      () => guard.assertRequestAllowed("DELETE", "/bim360/docs/v1/permissions"),
      (error: unknown) => error instanceof SafetyError,
    );
  });

  it("allows writes only when explicitly unlocked", () => {
    const guard = createSafetyGuard(true);
    guard.assertRequestAllowed("POST", "/example");
  });

  it("blocks non-GET requests through the HTTP client by default", async () => {
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });

    await assert.rejects(
      () => client.request({ method: "POST", path: "/example", body: { ok: true } }),
      (error: unknown) => error instanceof SafetyError,
    );
  });
});

describe("write scaffolding", () => {
  it("returns a dry-run plan unless apply is set", async () => {
    const plan = createDryRunPlan({
      action: "example-write",
      method: "POST",
      path: "/example",
      summary: "Would create an example resource",
    });
    const result = await prepareWrite({
      plan,
      apply: false,
      confirm: async () => true,
      snapshotName: "example",
      snapshotData: { before: true },
      formaHome: mkdtempSync(join(tmpdir(), "forma-snap-")),
    });
    assert.equal(result.applied, false);
    assert.equal(result.plan.dryRun, true);
  });

  it("saves a local snapshot before an applied write", async () => {
    const formaHome = mkdtempSync(join(tmpdir(), "forma-snap-"));
    const plan = createDryRunPlan({
      action: "example-write",
      method: "PATCH",
      path: "/example",
      summary: "Would update an example resource",
    });
    const result = await prepareWrite({
      plan,
      apply: true,
      confirm: async () => true,
      snapshotName: "example",
      snapshotData: { folders: [] },
      formaHome,
    });
    assert.equal(result.applied, true);
    assert.ok(result.snapshotPath);
    const saved = JSON.parse(readFileSync(result.snapshotPath, "utf8")) as {
      folders: unknown[];
    };
    assert.deepEqual(saved.folders, []);
  });
});
