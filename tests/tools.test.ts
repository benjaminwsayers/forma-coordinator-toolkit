import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportProjectUsers } from "../src/tools/users.js";
import { getFolderTree } from "../src/tools/folders.js";
import { listHubs } from "../src/tools/hubs.js";
import { listIssues } from "../src/tools/issues.js";
import { listProjects } from "../src/tools/projects.js";
import { auditPermissions } from "../src/tools/permissions.js";
import { listReviews } from "../src/tools/reviews.js";
import { createMockFetch, createTestContext, jsonResponse, readFixture } from "./helpers.js";

function routeFixture(url: string): Response {
  if (url.includes("/project/v1/hubs") && !url.includes("/projects")) {
    if (url.includes("page=1")) {
      return jsonResponse(readFixture("hubs-page-2.json"));
    }
    return jsonResponse(readFixture("hubs-page-1.json"));
  }
  if (url.includes("/topFolders")) {
    return jsonResponse(readFixture("top-folders.json"));
  }
  if (url.includes("/projects") && url.includes("/project/v1/hubs/")) {
    return jsonResponse(readFixture("projects.json"));
  }
  if (url.includes("/construction/admin/v1/projects/") && url.includes("/users")) {
    return jsonResponse(readFixture("project-users.json"));
  }
  if (url.includes("/folders/") && url.includes("/contents")) {
    if (url.includes(encodeURIComponent("urn:example:folder:wip"))) {
      return jsonResponse(readFixture("folder-contents-empty.json"));
    }
    return jsonResponse(readFixture("folder-contents.json"));
  }
  if (url.includes("/permissions")) {
    return jsonResponse(readFixture("folder-permissions.json"));
  }
  if (url.includes("/construction/reviews/") && url.includes("/workflows")) {
    const status = new URL(url).searchParams.get("filter[status]");
    if (status === "INACTIVE") {
      return jsonResponse(readFixture("workflows-inactive.json"));
    }
    return jsonResponse(readFixture("workflows-active.json"));
  }
  if (url.includes("/construction/reviews/")) {
    return jsonResponse(readFixture("reviews.json"));
  }
  if (url.includes("/construction/issues/") && url.includes("/issue-types")) {
    return jsonResponse(readFixture("issue-types.json"));
  }
  if (url.includes("/construction/issues/")) {
    return jsonResponse(readFixture("issues.json"));
  }
  return jsonResponse({ message: `unhandled ${url}` }, 404);
}

describe("read-only tool handlers", () => {
  const context = createTestContext(createMockFetch((url) => routeFixture(url)));

  it("lists hubs from paginated fixtures", async () => {
    const hubs = await listHubs(context);
    assert.equal(hubs.length, 2);
    assert.equal(hubs[0]?.name, "Example Hub");
  });

  it("lists projects for a hub", async () => {
    const projects = await listProjects(context, "b.hub-example-0001");
    assert.equal(projects[0]?.id, "b.project-example-0001");
  });

  it("exports project users, roles, companies, and products", async () => {
    const result = await exportProjectUsers(context, "b.project-example-0001");
    assert.equal(result.total, 1);
    assert.equal(result.users[0]?.email, "alex.coordinator@example.com");
    assert.equal(result.users[0]?.companyName, "Example Studio");
    assert.equal(result.users[0]?.roles[0]?.name, "Coordinator");
    assert.equal(result.users[0]?.products[0]?.key, "docs");
    assert.equal(result.users[0]?.status, "active");
    assert.equal(result.users[0]?.projectAdmin, true);
  });

  it("builds a folder tree and permission audit", async () => {
    const tree = await getFolderTree(context, {
      hubId: "b.hub-example-0001",
      projectId: "b.project-example-0001",
    });
    assert.equal(tree[0]?.name, "Project Files");
    assert.equal(tree[0]?.children[0]?.name, "WIP");

    const audit = await auditPermissions(context, {
      hubId: "b.hub-example-0001",
      projectId: "b.project-example-0001",
    });
    assert.ok(audit.permissionCount >= 1);
    assert.equal(audit.rows[0]?.subjectType, "ROLE");
    assert.equal(audit.rows[0]?.name, "Coordinator");
    assert.ok(audit.matrix.subjects.length >= 1);
  });

  it("lists reviews and issues with summary counts", async () => {
    const reviews = await listReviews(context, "b.project-example-0001");
    assert.equal(reviews.summary.total, 2);
    assert.equal(reviews.summary.byStatus.OPEN, 1);

    const issues = await listIssues(context, "b.project-example-0001");
    assert.equal(issues.summary.total, 4);
    assert.equal(issues.summary.byStatus.open, 1);
  });
});
