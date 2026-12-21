import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { toCsv, toXlsx } from "../src/core/export.js";
import { SlidingWindowRateLimiter } from "../src/core/rate-limit.js";
import { exportProjectUsers, usersAuditSheets } from "../src/tools/users.js";
import { createMockFetch, createTestContext, jsonResponse, readFixture } from "./helpers.js";

function auditFetch(options?: {
  onRequest?: (url: string, init?: RequestInit) => void;
  paginateUsers?: boolean;
}): typeof fetch {
  return createMockFetch((url, init) => {
    options?.onRequest?.(url, init);
    const parsed = new URL(url);

    if (parsed.pathname.endsWith("/projects/project-example-0001") && !parsed.pathname.includes("/users") && !parsed.pathname.includes("/companies")) {
      return jsonResponse(readFixture("project-details.json"));
    }
    if (parsed.pathname.endsWith("/projects/project-example-0001/users")) {
      if (options?.paginateUsers && parsed.searchParams.get("offset") === "2") {
        return jsonResponse(readFixture("project-users-page-2.json"));
      }
      if (options?.paginateUsers) {
        return jsonResponse(readFixture("project-users-page-1.json"));
      }
      return jsonResponse({
        pagination: { limit: 200, offset: 0, totalResults: 4 },
        results: [
          ...(readFixture("project-users-page-1.json") as { results: unknown[] }).results,
          ...(readFixture("project-users-page-2.json") as { results: unknown[] }).results,
        ],
      });
    }
    if (parsed.pathname.endsWith("/projects/project-example-0001/companies")) {
      return jsonResponse(readFixture("project-companies.json"));
    }
    if (parsed.pathname.endsWith("/accounts/hub-example-0001/companies")) {
      return jsonResponse(readFixture("account-companies.json"));
    }
    if (parsed.pathname.includes("/users/user-example-0001/roles")) {
      return jsonResponse(readFixture("user-roles-alex.json"));
    }
    if (parsed.pathname.includes("/users/user-example-0002/roles")) {
      return jsonResponse(readFixture("user-roles-blair.json"));
    }
    if (parsed.pathname.includes("/roles")) {
      return jsonResponse(readFixture("user-roles-empty.json"));
    }
    return jsonResponse({ message: `unhandled ${url}` }, 404);
  });
}

describe("project users and roles audit", () => {
  it("lists paginated users with companies, roles, and status flags", async () => {
    const methods: string[] = [];
    const context = createTestContext(
      auditFetch({
        paginateUsers: true,
        onRequest: (_url, init) => {
          methods.push((init?.method ?? "GET").toUpperCase());
        },
      }),
    );

    const audit = await exportProjectUsers(context, "b.project-example-0001", {
      concurrency: 2,
    });

    assert.equal(audit.total, 4);
    assert.equal(audit.hubId, "hub-example-0001");
    assert.equal(audit.summary.pending, 1);
    assert.equal(audit.summary.disabled, 2);
    assert.equal(audit.summary.flagged, 3);
    assert.equal(audit.summary.projectAdmins, 1);

    const alex = audit.users.find((user) => user.email === "alex.coordinator@example.com");
    const blair = audit.users.find((user) => user.email === "blair.pending@example.com");
    const casey = audit.users.find((user) => user.email === "casey.disabled@example.com");
    const drew = audit.users.find((user) => user.email === "drew.deleted@example.com");

    assert.equal(alex?.status, "active");
    assert.equal(alex?.flag, "");
    assert.equal(alex?.projectAdmin, true);
    assert.deepEqual(
      alex?.roles.map((role) => role.name),
      ["Coordinator"],
    );

    assert.equal(blair?.status, "pending");
    assert.equal(blair?.flag, "PENDING");
    assert.equal(blair?.companyName, "Example Partners");
    assert.equal(blair?.roles[0]?.name, "Architect");

    assert.equal(casey?.status, "disabled");
    assert.equal(casey?.flag, "INACTIVE");
    assert.equal(drew?.status, "disabled");
    assert.equal(drew?.sourceStatus, "deleted");
    assert.equal(drew?.flag, "INACTIVE");

    assert.deepEqual(
      audit.companies.map((company) => company.name).sort(),
      ["Example Partners", "Example Studio"],
    );
    assert.ok(methods.every((method) => method === "GET"));
  });

  it("resolves missing company names from the account company directory", async () => {
    const context = createTestContext(
      createMockFetch((url) => {
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/projects/project-example-0001/users")) {
          return jsonResponse(readFixture("project-users-page-1.json"));
        }
        if (parsed.pathname.endsWith("/accounts/hub-example-0001/companies")) {
          return jsonResponse(readFixture("account-companies.json"));
        }
        if (parsed.pathname.includes("/roles")) {
          return jsonResponse(readFixture("user-roles-empty.json"));
        }
        return jsonResponse({ message: "missing" }, 404);
      }),
    );

    const audit = await exportProjectUsers(context, "project-example-0001", {
      hubId: "b.hub-example-0001",
    });
    const blair = audit.users.find((user) => user.id === "user-example-0002");
    assert.equal(blair?.companyName, "Example Partners");
    assert.equal(blair?.roles[0]?.name, "role-example-0002");
  });

  it("throttles Admin role reads to the configured window", async () => {
    let now = 0;
    const waits: number[] = [];
    const limiter = new SlidingWindowRateLimiter({
      maxRequests: 3,
      windowMs: 1_000,
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });
    const context = createTestContext(auditFetch());
    await exportProjectUsers(context, "b.project-example-0001", {
      limiter,
      concurrency: 1,
    });
    assert.ok(waits.length >= 1);
    assert.ok(waits.every((wait) => wait > 0));
  });

  it("exports CSV, JSON, and XLSX audit sheets", async () => {
    const context = createTestContext(auditFetch());
    const audit = await exportProjectUsers(context, "b.project-example-0001");
    const sheets = usersAuditSheets(audit);
    const usersSheet = sheets[0];
    assert.ok(usersSheet);

    const csv = toCsv(usersSheet);
    assert.match(csv, /^name,email,company,roles,status,flag,projectAdmin\n/);
    assert.match(csv, /blair.pending@example.com,Example Partners,Architect,pending,PENDING,false/);
    assert.match(csv, /casey.disabled@example.com,Example Studio,Viewer,disabled,INACTIVE,false/);

    const json = JSON.parse(JSON.stringify(audit)) as { users: Array<{ flag: string }> };
    assert.equal(json.users.filter((user) => user.flag === "PENDING").length, 1);

    const xlsx = toXlsx(sheets);
    assert.equal(xlsx.subarray(0, 2).toString("utf8"), "PK");
    const xml = xlsx.toString("utf8");
    assert.match(xml, /Alex Coordinator/);
    assert.match(xml, /PENDING/);
    assert.match(xml, /INACTIVE/);
    assert.match(xml, /Example Partners/);

    const outDir = mkdtempSync(join(tmpdir(), "forma-audit-"));
    const csvPath = join(outDir, "users.csv");
    const xlsxPath = join(outDir, "users.xlsx");
    writeFileSync(csvPath, csv, "utf8");
    writeFileSync(xlsxPath, xlsx);
    assert.match(readFileSync(csvPath, "utf8"), /PENDING/);
    assert.equal(readFileSync(xlsxPath).subarray(0, 2).toString("utf8"), "PK");
  });
});
