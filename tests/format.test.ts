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
} from "../src/cli/format.js";

const rows = [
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
const columns = ["name", "id", "status"];

describe("output formatters", () => {
  it("renders a stable table", () => {
    const table = formatTable(rows, columns);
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

  it("renders stable JSON", () => {
    assert.equal(
      formatJson(rows),
      `${JSON.stringify(rows, null, 2)}\n`,
    );
  });

  it("renders stable CSV and quotes commas", () => {
    assert.equal(
      formatCsv(rows, columns),
      [
        "name,id,status",
        "Example Project,b.project-example-0001,active",
        '"Harbour, Offices",b.project-example-0002,archived',
        "",
      ].join("\n"),
    );
  });

  it("keeps --json as an alias for JSON output", () => {
    assert.equal(resolveOutputFormat({ json: true }), "json");
    assert.equal(resolveOutputFormat({ format: "csv" }), "csv");
    assert.equal(resolveOutputFormat({}), "table");
  });

  it("writes formatted output to a local file", () => {
    const outputPath = join(mkdtempSync(join(tmpdir(), "forma-out-")), "projects.csv");
    emitFormattedOutput({
      format: "csv",
      jsonValue: rows,
      rows,
      columns,
      outputPath,
    });
    assert.equal(readFileSync(outputPath, "utf8"), formatCsv(rows, columns));
  });
});
