(function (global) {
  function csvEscape(value) {
    const text = value === undefined || value === null ? "" : String(value);
    if (/[",\n\r]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`;
    }
    return text;
  }

  function formatJson(value) {
    return `${JSON.stringify(value, null, 2)}\n`;
  }

  function formatCsv(rows, columns) {
    const lines = [
      columns.map(csvEscape).join(","),
      ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(",")),
    ];
    return `${lines.join("\n")}\n`;
  }

  function formatTable(rows, columns) {
    if (rows.length === 0) {
      return "(no rows)\n";
    }

    const widths = columns.map((column) =>
      Math.max(column.length, ...rows.map((row) => String(row[column] ?? "").length)),
    );

    const render = (values) =>
      values.map((value, index) => value.padEnd(widths[index] ?? value.length)).join("  ");

    return `${[
      render(columns),
      render(widths.map((width) => "-".repeat(width))),
      ...rows.map((row) => render(columns.map((column) => String(row[column] ?? "")))),
    ].join("\n")}\n`;
  }

  function formatMatrixCell(cell) {
    if (!cell) {
      return "";
    }
    switch (cell.grant) {
      case "explicit":
        return `${cell.effectiveLevel} (explicit)`;
      case "inherited":
        return `${cell.effectiveLevel} (inherited)`;
      case "both":
        return `${cell.effectiveLevel} (both; explicit: ${cell.explicitLevel}; inherited: ${cell.inheritedLevel})`;
      default:
        return cell.effectiveLevel || "";
    }
  }

  global.FormaDemoFormat = {
    csvEscape,
    formatJson,
    formatCsv,
    formatTable,
    formatMatrixCell,
  };
})(window);
