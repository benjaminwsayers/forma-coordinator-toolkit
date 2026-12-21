import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isIssueOpen, isIssueOverdue, listIssues } from "../src/tools/issues.js";
import { listReviewWorkflows, listReviews } from "../src/tools/reviews.js";
import { createMockFetch, createTestContext, jsonResponse, readFixture } from "./helpers.js";

interface RecordedRequest {
  method: string;
  url: string;
}

function routeReviewsAndIssues(
  url: string,
  options: { paginate?: boolean } = {},
): Response {
  const parsed = new URL(url);
  const offset = parsed.searchParams.get("offset") ?? "0";

  if (parsed.pathname.includes("/workflows")) {
    const status = parsed.searchParams.get("filter[status]");
    if (status === "INACTIVE") {
      return jsonResponse(readFixture("workflows-inactive.json"));
    }
    return jsonResponse(readFixture("workflows-active.json"));
  }

  if (parsed.pathname.endsWith("/reviews")) {
    if (options.paginate) {
      return jsonResponse(
        offset === "0"
          ? readFixture("reviews-page-1.json")
          : readFixture("reviews-page-2.json"),
      );
    }
    const status = parsed.searchParams.get("filter[status]");
    const fixture = readFixture("reviews.json") as {
      results: Array<{ status: string }>;
      pagination: Record<string, unknown>;
    };
    if (!status) {
      return jsonResponse(fixture);
    }
    const results = fixture.results.filter((review) => review.status === status);
    return jsonResponse({
      pagination: { ...fixture.pagination, totalResults: results.length },
      results,
    });
  }

  if (parsed.pathname.includes("/issue-types")) {
    return jsonResponse(readFixture("issue-types.json"));
  }

  if (parsed.pathname.endsWith("/issues")) {
    if (options.paginate) {
      return jsonResponse(
        offset === "0"
          ? readFixture("issues-page-1.json")
          : readFixture("issues-page-2.json"),
      );
    }

    const fixture = readFixture("issues.json") as {
      results: Array<{ status: string; assignedTo?: string }>;
      pagination: Record<string, unknown>;
    };
    const status = parsed.searchParams.get("filter[status]");
    const assignedTo = parsed.searchParams.get("filter[assignedTo]");
    const results = fixture.results.filter((issue) => {
      if (status && issue.status !== status) {
        return false;
      }
      if (assignedTo && issue.assignedTo !== assignedTo) {
        return false;
      }
      return true;
    });
    return jsonResponse({
      pagination: { ...fixture.pagination, totalResults: results.length },
      results,
    });
  }

  return jsonResponse({ message: `unhandled ${url}` }, 404);
}

function createRecordingContext(options: { paginate?: boolean } = {}) {
  const requests: RecordedRequest[] = [];
  const context = createTestContext(
    createMockFetch((url, init) => {
      requests.push({
        method: (init?.method ?? "GET").toUpperCase(),
        url,
      });
      return routeReviewsAndIssues(url, options);
    }),
  );
  return { context, requests };
}

describe("reviews and issues listing", () => {
  it("lists reviews with workflow, current step, and dates", async () => {
    const { context, requests } = createRecordingContext();
    const result = await listReviews(context, "b.project-example-0001");

    assert.equal(result.summary.total, 2);
    assert.equal(result.reviews[0]?.workflowName, "Design review");
    assert.equal(result.reviews[0]?.currentStepName, "Reviewer");
    assert.equal(result.reviews[0]?.currentStepDueDate, "2026-01-15T00:00:00.000Z");
    assert.equal(result.reviews[0]?.createdAt, "2026-01-10T09:00:00.000Z");
    assert.equal(result.reviews[1]?.finishedAt, "2025-12-18T16:00:00.000Z");
    assert.ok(requests.every((request) => request.method === "GET"));
  });

  it("lists active and inactive review workflows", async () => {
    const { context, requests } = createRecordingContext();
    const result = await listReviewWorkflows(context, "b.project-example-0001");

    assert.equal(result.workflows.length, 2);
    assert.deepEqual(
      result.workflows.map((workflow) => workflow.name),
      ["Design review", "Legacy review"],
    );
    assert.equal(result.workflows[0]?.stepCount, 3);
    assert.equal(result.summary.byStatus.ACTIVE, 1);
    assert.equal(result.summary.byStatus.INACTIVE, 1);
    assert.ok(requests.every((request) => request.method === "GET"));
    assert.ok(requests.some((request) => request.url.includes("filter%5Bstatus%5D=ACTIVE")));
    assert.ok(requests.some((request) => request.url.includes("filter%5Bstatus%5D=INACTIVE")));
  });

  it("follows review pagination", async () => {
    const { context, requests } = createRecordingContext({ paginate: true });
    const result = await listReviews(context, "b.project-example-0001");

    assert.deepEqual(
      result.reviews.map((review) => review.id),
      ["review-example-0001", "review-example-0002"],
    );
    assert.equal(result.reviews[1]?.workflowName, "Legacy review");
    assert.ok(requests.some((request) => request.url.includes("/reviews") && request.url.includes("offset=1")));
  });

  it("filters reviews by status", async () => {
    const { context, requests } = createRecordingContext();
    const result = await listReviews(context, "b.project-example-0001", { status: "OPEN" });

    assert.equal(result.reviews.length, 1);
    assert.equal(result.reviews[0]?.status, "OPEN");
    assert.ok(requests.some((request) => request.url.includes("filter%5Bstatus%5D=OPEN")));
  });

  it("lists issues with type, assignee, and due date", async () => {
    const { context } = createRecordingContext();
    const result = await listIssues(context, "b.project-example-0001", {
      now: new Date("2026-02-01T00:00:00.000Z"),
    });

    assert.equal(result.summary.total, 4);
    assert.equal(result.issues[0]?.type, "Coordination");
    assert.equal(result.issues[0]?.subtype, "Clash");
    assert.equal(result.issues[0]?.assignedTo, "user-example-0001");
    assert.equal(result.issues[0]?.dueDate, "2026-01-10");
    assert.equal(result.issues[0]?.overdue, true);
    assert.equal(result.issues[2]?.overdue, false);
  });

  it("follows issue pagination and strips the project b. prefix", async () => {
    const { context, requests } = createRecordingContext({ paginate: true });
    const result = await listIssues(context, "b.project-example-0001", {
      now: new Date("2026-02-01T00:00:00.000Z"),
    });

    assert.deepEqual(
      result.issues.map((issue) => issue.id),
      ["issue-example-0001", "issue-example-0002"],
    );
    assert.ok(
      requests.some((request) =>
        request.url.includes("/construction/issues/v1/projects/project-example-0001/issues"),
      ),
    );
    assert.ok(requests.some((request) => request.url.includes("/issues") && request.url.includes("offset=1")));
    assert.ok(requests.every((request) => request.method === "GET"));
  });

  it("filters open and overdue issues by date", async () => {
    const { context } = createRecordingContext();
    const now = new Date("2026-02-01T00:00:00.000Z");

    const open = await listIssues(context, "b.project-example-0001", { open: true, now });
    assert.deepEqual(
      open.issues.map((issue) => issue.id),
      ["issue-example-0001", "issue-example-0003", "issue-example-0004"],
    );

    const overdue = await listIssues(context, "b.project-example-0001", {
      overdue: true,
      now,
    });
    assert.deepEqual(
      overdue.issues.map((issue) => issue.id),
      ["issue-example-0001"],
    );
    assert.equal(overdue.issues[0]?.overdue, true);
  });

  it("filters issues by status and assignee", async () => {
    const { context, requests } = createRecordingContext();
    const result = await listIssues(context, "b.project-example-0001", {
      status: "pending",
      assignee: "user-example-0001",
      now: new Date("2026-02-01T00:00:00.000Z"),
    });

    assert.equal(result.issues.length, 1);
    assert.equal(result.issues[0]?.id, "issue-example-0003");
    assert.ok(requests.some((request) => request.url.includes("filter%5Bstatus%5D=pending")));
    assert.ok(requests.some((request) => request.url.includes("filter%5BassignedTo%5D=user-example-0001")));
  });

  it("treats closed issues as not open or overdue", () => {
    const now = new Date("2026-02-01T00:00:00.000Z");
    assert.equal(isIssueOpen("open"), true);
    assert.equal(isIssueOpen("closed"), false);
    assert.equal(
      isIssueOverdue({ status: "closed", dueDate: "2026-01-10" }, now),
      false,
    );
    assert.equal(
      isIssueOverdue({ status: "open", dueDate: "2026-02-01" }, now),
      false,
    );
    assert.equal(
      isIssueOverdue({ status: "open", dueDate: "2026-01-31" }, now),
      true,
    );
  });
});
