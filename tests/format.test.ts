import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  formatCsv,
  formatJson,
  formatTable,
  resolveOutputFormat,
  writeFormattedOutput,
} from "../src/cli/format.js";

const rows = [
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
const columns = ["name", "status", "workflow"];

describe("output formatters", () => {
  it("renders a padded table", () => {
    const table = formatTable(rows, columns);
    assert.match(table, /^name\s+status\s+workflow/m);
    assert.match(table, /WIP review\s+OPEN\s+Design review/);
    assert.match(table, /Closed, review/);
  });

  it("renders JSON with stable pretty printing", () => {
    const json = formatJson({ total: 2, rows });
    assert.equal(json.endsWith("\n"), true);
    assert.deepEqual(JSON.parse(json), { total: 2, rows });
  });

  it("renders CSV and escapes commas and quotes", () => {
    const csv = formatCsv(rows, columns);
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

  it("writes formatted output to a local file", () => {
    const dir = mkdtempSync(join(tmpdir(), "forma-output-"));
    const path = join(dir, "reviews.csv");
    writeFormattedOutput(formatCsv(rows, columns), path);
    assert.equal(readFileSync(path, "utf8"), formatCsv(rows, columns));
  });

  it("keeps --json as an alias for JSON output", () => {
    assert.equal(resolveOutputFormat({ json: true, format: "csv" }), "json");
    assert.equal(resolveOutputFormat({ format: "csv" }), "csv");
    assert.equal(resolveOutputFormat({}), "table");
  });
});
