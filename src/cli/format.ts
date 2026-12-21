import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type OutputFormat = "table" | "json" | "csv";

export type TableCell = string | number | boolean | undefined;

export type TableRow = Record<string, TableCell>;

export function printJson(value: unknown): void {
  process.stdout.write(formatJson(value));
}

export function printTable(rows: TableRow[], columns: string[]): void {
  process.stdout.write(formatTable(rows, columns));
}

export function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function formatTable(rows: TableRow[], columns: string[]): string {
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

export function formatCsv(rows: TableRow[], columns: string[]): string {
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
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, text, "utf8");
    return;
  }
  process.stdout.write(text);
}

export function emitFormattedOutput(input: {
  format: OutputFormat;
  jsonValue: unknown;
  rows: TableRow[];
  columns: string[];
  outputPath?: string;
}): void {
  let text: string;
  switch (input.format) {
    case "json":
      text = formatJson(input.jsonValue);
      break;
    case "csv":
      text = formatCsv(input.rows, input.columns);
      break;
    case "table":
      text = formatTable(input.rows, input.columns);
      break;
    default: {
      const exhaustive: never = input.format;
      throw new Error(`Unsupported format: ${String(exhaustive)}`);
    }
  }

  if (input.outputPath) {
    writeFormattedOutput(text, input.outputPath);
    process.stderr.write(`Wrote ${input.outputPath}\n`);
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
