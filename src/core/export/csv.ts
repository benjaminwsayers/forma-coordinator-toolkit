export function toCsv(
  rows: Array<Record<string, string>>,
  columns: string[],
): string {
  const lines = [columns.map(escapeCsv).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => escapeCsv(row[column] ?? "")).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}
