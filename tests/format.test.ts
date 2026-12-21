import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  emitFormattedOutput,
  formatCsv,
  formatJson,
  formatTable,
  resolveOutputFormat,
  writeFormattedOutput,
} from "../src/cli/format.js";

const projectRows = [
  {
    name: "Example Project",
    id: "b.project-example-0001",
    status: "active",
  },
  {
    name: "Harbour, Offices",
    id: "b.project-example-0002",
    status: "archived",
  },
];
const projectColumns = ["name", "id", "status"];

const reviewRows = [
  {
    name: "WIP review",
    status: "OPEN",
    workflow: "Design review",
  },
  {
    name: "Closed, review",
    status: "CLOSED",
    workflow: 'Design "review"',
  },
];
const reviewColumns = ["name", "status", "workflow"];

describe("output formatters", () => {
  it("renders a stable project table", () => {
    const table = formatTable(projectRows, projectColumns);
    assert.equal(
      table,
      [
        "name              id                      status  ",
        "----------------  ----------------------  --------",
        "Example Project   b.project-example-0001  active  ",
        "Harbour, Offices  b.project-example-0002  archived",
        "",
      ].join("\n"),
    );
  });

  it("renders a padded review table", () => {
    const table = formatTable(reviewRows, reviewColumns);
    assert.match(table, /^name\s+status\s+workflow/m);
    assert.match(table, /WIP review\s+OPEN\s+Design review/);
    assert.match(table, /Closed, review/);
  });

  it("renders stable JSON", () => {
    assert.equal(
      formatJson(projectRows),
      `${JSON.stringify(projectRows, null, 2)}\n`,
    );
  });

  it("renders JSON with stable pretty printing", () => {
    const json = formatJson({ total: 2, rows: reviewRows });
    assert.equal(json.endsWith("\n"), true);
    assert.deepEqual(JSON.parse(json), { total: 2, rows: reviewRows });
  });

  it("renders stable project CSV and quotes commas", () => {
    assert.equal(
      formatCsv(projectRows, projectColumns),
      [
        "name,id,status",
        "Example Project,b.project-example-0001,active",
        '"Harbour, Offices",b.project-example-0002,archived',
        "",
      ].join("\n"),
    );
  });

  it("renders CSV and escapes commas and quotes", () => {
    const csv = formatCsv(reviewRows, reviewColumns);
    assert.equal(
      csv,
      [
        "name,status,workflow",
        "WIP review,OPEN,Design review",
        '"Closed, review",CLOSED,"Design ""review"""',
        "",
      ].join("\n"),
    );
  });

  it("keeps --json as an alias for JSON output", () => {
    assert.equal(resolveOutputFormat({ json: true }), "json");
    assert.equal(resolveOutputFormat({ json: true, format: "csv" }), "json");
    assert.equal(resolveOutputFormat({ format: "csv" }), "csv");
    assert.equal(resolveOutputFormat({}), "table");
  });

  it("writes formatted output to a local file", () => {
    const outputPath = join(mkdtempSync(join(tmpdir(), "forma-out-")), "projects.csv");
    emitFormattedOutput({
      format: "csv",
      jsonValue: projectRows,
      rows: projectRows,
      columns: projectColumns,
      outputPath,
    });
    assert.equal(readFileSync(outputPath, "utf8"), formatCsv(projectRows, projectColumns));
  });

  it("writes review CSV output to a local file", () => {
    const dir = mkdtempSync(join(tmpdir(), "forma-output-"));
    const path = join(dir, "reviews.csv");
    writeFormattedOutput(formatCsv(reviewRows, reviewColumns), path);
    assert.equal(readFileSync(path, "utf8"), formatCsv(reviewRows, reviewColumns));
  });
});
