import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOutputFormat, toCsv, toXlsx } from "../src/core/export.js";

describe("audit export helpers", () => {
  it("parses supported output formats", () => {
    assert.equal(parseOutputFormat(undefined), "table");
    assert.equal(parseOutputFormat(undefined, true), "json");
    assert.equal(parseOutputFormat("csv"), "csv");
    assert.equal(parseOutputFormat("xlsx"), "xlsx");
    assert.throws(() => parseOutputFormat("pdf"), /Unsupported format/);
  });

  it("escapes CSV fields that contain commas or quotes", () => {
    const csv = toCsv({
      name: "Users",
      columns: ["name", "roles"],
      rows: [{ name: "Alex Coordinator", roles: 'Coordinator, "Lead"' }],
    });
    assert.equal(csv, 'name,roles\nAlex Coordinator,"Coordinator, ""Lead"""\n');
  });

  it("writes a minimal XLSX workbook with inline strings", () => {
    const workbook = toXlsx([
      {
        name: "Users",
        columns: ["name", "flag"],
        rows: [{ name: "Blair Pending", flag: "PENDING" }],
      },
    ]);
    assert.equal(workbook.subarray(0, 2).toString("utf8"), "PK");
    assert.match(workbook.toString("utf8"), /Blair Pending/);
    assert.match(workbook.toString("utf8"), /PENDING/);
  });
});
