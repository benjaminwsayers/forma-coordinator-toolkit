import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApsHttpClient } from "../src/core/http.js";
import { createSafetyGuard } from "../src/core/safety.js";
import { ToolkitError } from "../src/core/errors.js";
import { listHubs } from "../src/tools/hubs.js";
import {
  listProjectTemplates,
  listProjects,
  resolveProject,
} from "../src/tools/projects.js";
import {
  createMockFetch,
  createTestContext,
  jsonResponse,
  readFixture,
} from "./helpers.js";

interface CapturedRequest {
  url: string;
  headers: Record<string, string>;
}

function headerMap(init?: RequestInit): Record<string, string> {
  const headers = init?.headers;
  if (!headers || Array.isArray(headers) || headers instanceof Headers) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key, String(value)]),
  );
}

function routeListing(url: string): Response {
  const parsed = new URL(url);

  if (parsed.pathname === "/project/v1/hubs") {
    if (parsed.searchParams.get("page") === "1") {
      return jsonResponse(readFixture("hubs-page-2.json"));
    }
    return jsonResponse(readFixture("hubs-page-1.json"));
  }

  if (parsed.pathname === "/project/v1/hubs/b.hub-example-0001/projects") {
    if (parsed.searchParams.get("page") === "1") {
      return jsonResponse(readFixture("projects-page-2.json"));
    }
    return jsonResponse(readFixture("projects-page-1.json"));
  }

  if (parsed.pathname === "/construction/admin/v1/accounts/hub-example-0001/projects") {
    const classification = parsed.searchParams.get("filter[classification]");
    if (classification === "template") {
      return jsonResponse(readFixture("admin-templates.json"));
    }
    const offset = parsed.searchParams.get("offset");
    if (offset === "2" || offset === "200") {
      return jsonResponse(readFixture("admin-projects-page-2.json"));
    }
    return jsonResponse(readFixture("admin-projects-page-1.json"));
  }

  return jsonResponse({ message: `unhandled ${url}` }, 404);
}

describe("hubs and projects listing", () => {
  it("lists hubs across paginated Data Management pages and regions", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const hubs = await listHubs(context);
    assert.deepEqual(
      hubs.map((hub) => ({ id: hub.id, region: hub.region })),
      [
        { id: "b.hub-example-0001", region: "EMEA" },
        { id: "b.hub-example-0002", region: "US" },
      ],
    );
  });

  it("filters hubs by name", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const hubs = await listHubs(context, { name: "two" });
    assert.equal(hubs.length, 1);
    assert.equal(hubs[0]?.id, "b.hub-example-0002");
  });

  it("lists projects with Admin status, type, and dates after pagination", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const projects = await listProjects(context, "b.hub-example-0001");
    assert.equal(projects.length, 3);
    const example = projects.find((project) => project.id === "b.project-example-0001");
    assert.equal(example?.status, "active");
    assert.equal(example?.type, "Office");
    assert.equal(example?.startDate, "2024-01-15");
    assert.equal(example?.endDate, "2026-12-31");
    assert.equal(example?.createdAt, "2024-01-10T09:00:00.000Z");
    assert.equal(example?.classification, "production");
  });

  it("sends the hub region on Admin and Data Management project requests", async () => {
    const captured: CapturedRequest[] = [];
    const context = createTestContext(
      createMockFetch((url, init) => {
        captured.push({ url, headers: headerMap(init) });
        return routeListing(url);
      }),
    );

    await listProjects(context, "hub-example-0001");

    const projectCalls = captured.filter(
      (call) =>
        call.url.includes("/project/v1/hubs/b.hub-example-0001/projects")
        || call.url.includes("/construction/admin/v1/accounts/hub-example-0001/projects"),
    );
    assert.ok(projectCalls.length >= 2);
    for (const call of projectCalls) {
      assert.equal(call.headers.Region, "EMEA");
      assert.equal(call.headers["x-ads-region"], "EMEA");
    }
  });

  it("filters projects by status and name", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const archived = await listProjects(context, "b.hub-example-0001", {
      status: "archived",
    });
    assert.deepEqual(
      archived.map((project) => project.id),
      ["b.project-example-0003"],
    );

    const named = await listProjects(context, "b.hub-example-0001", {
      name: "harbour",
    });
    assert.equal(named.length, 1);
    assert.equal(named[0]?.name, "Harbour Offices");
  });

  it("lists project templates with classification=template", async () => {
    const seen: string[] = [];
    const context = createTestContext(
      createMockFetch((url) => {
        seen.push(url);
        return routeListing(url);
      }),
    );
    const templates = await listProjectTemplates(context, "b.hub-example-0001");
    assert.equal(templates.length, 1);
    assert.equal(templates[0]?.id, "b.template-example-0001");
    assert.equal(templates[0]?.classification, "template");
    assert.ok(
      seen.some((url) => url.includes("filter%5Bclassification%5D=template")
        || url.includes("filter[classification]=template")),
    );
  });

  it("resolves a unique project name to an ID", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const project = await resolveProject(context, {
      project: "Harbour Offices",
      hubId: "b.hub-example-0001",
    });
    assert.equal(project.id, "b.project-example-0002");
  });

  it("resolves a project ID with or without the b. prefix", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    const project = await resolveProject(context, {
      project: "project-example-0001",
      hubId: "b.hub-example-0001",
    });
    assert.equal(project.id, "b.project-example-0001");
  });

  it("errors clearly when a project name is ambiguous", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    await assert.rejects(
      () =>
        resolveProject(context, {
          project: "Example Project",
          hubId: "b.hub-example-0001",
        }),
      (error: unknown) =>
        error instanceof ToolkitError
        && error.code === "PROJECT_AMBIGUOUS"
        && error.message.includes("b.project-example-0001")
        && error.message.includes("b.project-example-0003"),
    );
  });

  it("errors clearly when a project name is not found", async () => {
    const context = createTestContext(createMockFetch((url) => routeListing(url)));
    await assert.rejects(
      () =>
        resolveProject(context, {
          project: "Missing Tower",
          hubId: "b.hub-example-0001",
        }),
      (error: unknown) =>
        error instanceof ToolkitError
        && error.code === "PROJECT_NOT_FOUND"
        && error.message.includes("Missing Tower"),
    );
  });

  it("falls back to Data Management projects when Admin listing is unavailable", async () => {
    const context = createTestContext(
      createMockFetch((url) => {
        if (url.includes("/construction/admin/v1/")) {
          return jsonResponse({ message: "forbidden" }, 403);
        }
        return routeListing(url);
      }),
    );
    const projects = await listProjects(context, "b.hub-example-0001");
    assert.equal(projects.length, 3);
    assert.equal(projects[0]?.id.startsWith("b.project-example-"), true);
  });

  it("lets per-request region headers override the client default", async () => {
    const captured: CapturedRequest[] = [];
    const client = new ApsHttpClient({
      getAccessToken: async () => "token",
      safety: createSafetyGuard(false),
      region: "US",
      fetchImpl: createMockFetch((url, init) => {
        captured.push({ url, headers: headerMap(init) });
        return jsonResponse({ data: [] });
      }),
    });

    await client.get("/project/v1/hubs", undefined, {
      Region: "EMEA",
      "x-ads-region": "EMEA",
    });
    assert.equal(captured[0]?.headers.Region, "EMEA");
    assert.equal(captured[0]?.headers["x-ads-region"], "EMEA");
  });
});
