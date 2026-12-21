import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { permissionLevel } from "../src/core/aps/permission-levels.js";
import { readStoredZip } from "../src/core/export/xlsx.js";
import { getFolderTree } from "../src/tools/folders.js";
import {
  auditPermissions,
  permissionAuditCsv,
  permissionAuditJson,
  permissionAuditXlsx,
  writePermissionAuditExports,
} from "../src/tools/permissions.js";
import {
  createMockFetch,
  createTestContext,
  jsonResponse,
  readFixture,
} from "./helpers.js";

function folderIdFromUrl(url: string): string | undefined {
  const match = url.match(/\/folders\/([^/]+)\//);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function routeAuditFixture(url: string, init?: RequestInit): Response {
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET") {
    return jsonResponse({ message: `blocked ${method}` }, 405);
  }

  if (url.includes("/topFolders")) {
    return jsonResponse(readFixture("top-folders-nested.json"));
  }
  if (url.includes("/construction/admin/v1/projects/") && url.includes("/users")) {
    return jsonResponse(readFixture("project-users-directory.json"));
  }
  if (url.includes("/contents")) {
    const folderId = folderIdFromUrl(url);
    switch (folderId) {
      case "urn:example:folder:project-files":
        return jsonResponse(readFixture("folder-contents-project-files.json"));
      case "urn:example:folder:wip":
        return jsonResponse(readFixture("folder-contents-wip.json"));
      case "urn:example:folder:shared":
      case "urn:example:folder:models":
      case "urn:example:folder:plans":
        return jsonResponse(readFixture("folder-contents-empty.json"));
      default:
        return jsonResponse({ message: `unhandled contents ${url}` }, 404);
    }
  }
  if (url.includes("/permissions")) {
    const folderId = folderIdFromUrl(url);
    switch (folderId) {
      case "urn:example:folder:project-files":
        return jsonResponse(readFixture("folder-permissions-project-files.json"));
      case "urn:example:folder:wip":
        return jsonResponse(readFixture("folder-permissions-wip.json"));
      case "urn:example:folder:shared":
        return jsonResponse(readFixture("folder-permissions-shared.json"));
      case "urn:example:folder:models":
        return jsonResponse(readFixture("folder-permissions-models.json"));
      case "urn:example:folder:plans":
        return jsonResponse(readFixture("folder-permissions-plans.json"));
      default:
        return jsonResponse({ message: `unhandled permissions ${url}` }, 404);
    }
  }
  return jsonResponse({ message: `unhandled ${url}` }, 404);
}

describe("folder permission levels", () => {
  it("maps Forma levels including PUBLISH_MARKUP", () => {
    assert.equal(
      permissionLevel(["VIEW", "DOWNLOAD", "COLLABORATE", "PUBLISH_MARKUP"]),
      "View/Download+Publish markups",
    );
    assert.equal(
      permissionLevel([
        "PUBLISH",
        "VIEW",
        "DOWNLOAD",
        "COLLABORATE",
        "PUBLISH_MARKUP",
        "EDIT",
        "CONTROL",
      ]),
      "Full control",
    );
    assert.equal(permissionLevel(["PUBLISH"]), "Upload only");
  });
});

describe("folder tree and permissions audit", () => {
  const methods: string[] = [];
  const context = createTestContext(
    createMockFetch((url, init) => {
      methods.push((init?.method ?? "GET").toUpperCase());
      return routeAuditFixture(url, init);
    }),
  );

  it("walks nested top folders including Project Files and Plans", async () => {
    const tree = await getFolderTree(context, {
      hubId: "b.hub-example-0001",
      projectId: "b.project-example-0001",
    });

    assert.deepEqual(
      tree.map((folder) => folder.name),
      ["Project Files", "Plans"],
    );
    assert.equal(tree[0]?.children[0]?.name, "WIP");
    assert.equal(tree[0]?.children[0]?.children[0]?.name, "Models");
    assert.equal(tree[0]?.children[1]?.path, "/Project Files/Shared");
  });

  it("audits every folder, resolves subjects, and distinguishes inherited vs explicit grants", async () => {
    const audit = await auditPermissions(context, {
      hubId: "b.hub-example-0001",
      projectId: "b.project-example-0001",
    });

    assert.equal(audit.folderCount, 5);
    assert.deepEqual(
      audit.folders.map((folder) => folder.path),
      [
        "/Project Files",
        "/Project Files/WIP",
        "/Project Files/WIP/Models",
        "/Project Files/Shared",
        "/Plans",
      ],
    );

    const projectFilesRole = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files" && row.subjectType === "ROLE",
    );
    assert.equal(projectFilesRole?.name, "Coordinator");
    assert.equal(projectFilesRole?.grant, "explicit");
    assert.equal(projectFilesRole?.explicitLevel, "View/Download+Publish markups");
    assert.ok(projectFilesRole?.explicitActions.includes("PUBLISH_MARKUP"));

    const projectFilesCompany = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files" && row.subjectType === "COMPANY",
    );
    assert.equal(projectFilesCompany?.name, "Example Studio");

    const projectFilesUser = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files" && row.subjectId === "user-example-0001",
    );
    assert.equal(projectFilesUser?.name, "Alex Coordinator");
    assert.equal(projectFilesUser?.effectiveLevel, "Full control");

    const wipRole = audit.rows.find(
      (row) => row.folderPath === "/Project Files/WIP" && row.subjectType === "ROLE",
    );
    assert.equal(wipRole?.grant, "inherited");
    assert.equal(wipRole?.inheritedLevel, "View/Download+Publish markups");
    assert.equal(wipRole?.explicitLevel, "");

    const wipReviewer = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files/WIP" &&
        row.subjectId === "user-example-0002",
    );
    assert.equal(wipReviewer?.name, "Jordan Reviewer");
    assert.equal(wipReviewer?.grant, "both");
    assert.equal(wipReviewer?.explicitLevel, "View only");
    assert.equal(wipReviewer?.inheritedLevel, "View/Download");
    assert.equal(wipReviewer?.effectiveLevel, "View/Download");

    const modelsRole = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files/WIP/Models" &&
        row.subjectType === "ROLE",
    );
    assert.equal(modelsRole?.name, "Coordinator");
    assert.equal(modelsRole?.grant, "both");
    assert.ok(modelsRole?.effectiveActions.includes("PUBLISH_MARKUP"));
    assert.ok(modelsRole?.effectiveActions.includes("EDIT"));

    const sharedRole = audit.rows.find(
      (row) =>
        row.folderPath === "/Project Files/Shared" && row.subjectType === "ROLE",
    );
    assert.equal(sharedRole?.name, "Reviewer");
    assert.equal(
      sharedRole?.explicitLevel,
      "View/Download+Publish markups+Upload",
    );

    assert.ok(methods.every((method) => method === "GET"));
  });

  it("exports a folder by subject matrix as JSON, CSV, and XLSX", async () => {
    const audit = await auditPermissions(context, {
      hubId: "b.hub-example-0001",
      projectId: "b.project-example-0001",
    });

    const json = JSON.parse(permissionAuditJson(audit)) as {
      matrix: { subjects: Array<{ name: string }>; rows: unknown[] };
    };
    assert.equal(json.matrix.rows.length, 5);
    assert.ok(json.matrix.subjects.some((subject) => subject.name === "Coordinator"));

    const csv = permissionAuditCsv(audit);
    assert.match(csv, /^folder,/);
    assert.match(csv, /\/Project Files\/WIP\/Models/);
    assert.match(csv, /Coordinator \(ROLE\)/);
    assert.match(csv, /View\/Download\+Publish markups \(explicit\)/);
    assert.match(csv, /inherited/);

    const xlsx = permissionAuditXlsx(audit);
    assert.equal(xlsx.subarray(0, 2).toString("utf8"), "PK");
    const files = readStoredZip(xlsx);
    const matrixSheet = files.get("xl/worksheets/sheet1.xml") ?? "";
    const grantsSheet = files.get("xl/worksheets/sheet2.xml") ?? "";
    assert.match(matrixSheet, /Project Files/);
    assert.match(matrixSheet, /Jordan Reviewer \(USER\)/);
    assert.match(grantsSheet, /PUBLISH_MARKUP/);
    assert.match(grantsSheet, /inherited/);
    assert.match(grantsSheet, /explicit/);

    const outputDir = mkdtempSync(join(tmpdir(), "forma-permissions-"));
    const exported = writePermissionAuditExports(audit, outputDir);
    assert.equal(
      JSON.parse(readFileSync(exported.jsonPath, "utf8")).folderCount,
      5,
    );
    assert.match(readFileSync(exported.csvPath, "utf8"), /Example Studio \(COMPANY\)/);
    assert.equal(readFileSync(exported.xlsxPath).subarray(0, 2).toString("utf8"), "PK");
  });
});
