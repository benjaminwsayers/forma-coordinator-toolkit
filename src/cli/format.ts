import { writeFileSync } from "node:fs";

export type OutputFormat = "table" | "json" | "csv";

export type TableCell = string | number | boolean | undefined;

export function printJson(value: unknown): void {
  process.stdout.write(formatJson(value));
}

export function printTable(
  rows: Array<Record<string, TableCell>>,
  columns: string[],
): void {
  process.stdout.write(formatTable(rows, columns));
}

export function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function formatTable(
  rows: Array<Record<string, TableCell>>,
  columns: string[],
): string {
  if (rows.length === 0) {
    return "(no rows)\n";
  }

  const widths = columns.map((column) =>
    Math.max(
      column.length,
      ...rows.map((row) => String(row[column] ?? "").length),
    ),
  );

  const render = (values: string[]) =>
    values.map((value, index) => value.padEnd(widths[index] ?? value.length)).join("  ");

  const lines = [
    render(columns),
    render(widths.map((width) => "-".repeat(width))),
    ...rows.map((row) => render(columns.map((column) => String(row[column] ?? "")))),
  ];
  return `${lines.join("\n")}\n`;
}

export function formatCsv(
  rows: Array<Record<string, TableCell>>,
  columns: string[],
): string {
  const lines = [
    columns.map(csvEscape).join(","),
    ...rows.map((row) => columns.map((column) => csvEscape(String(row[column] ?? ""))).join(",")),
  ];
  return `${lines.join("\n")}\n`;
}

export function resolveOutputFormat(options: {
  json?: boolean;
  format?: string;
}): OutputFormat {
  if (options.json) {
    return "json";
  }
  const format = (options.format ?? "table").trim().toLowerCase();
  if (format === "table" || format === "json" || format === "csv") {
    return format;
  }
  throw new Error(`Unsupported format "${options.format}". Use table, json, or csv.`);
}

export function writeFormattedOutput(text: string, outputPath?: string): void {
  if (outputPath) {
    writeFileSync(outputPath, text, "utf8");
    return;
  }
  process.stdout.write(text);
}

export function printFolderTree(
  nodes: Array<{ name: string; path: string; children: unknown[] }>,
  indent = 0,
): void {
  for (const node of nodes) {
    process.stdout.write(`${"  ".repeat(indent)}${node.name}\n`);
    printFolderTree(
      node.children as Array<{ name: string; path: string; children: unknown[] }>,
      indent + 1,
    );
  }
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}
