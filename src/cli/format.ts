export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function printTable(
  rows: Array<Record<string, string | number | boolean | undefined>>,
  columns: string[],
): void {
  if (rows.length === 0) {
    process.stdout.write("(no rows)\n");
    return;
  }

  const widths = columns.map((column) =>
    Math.max(
      column.length,
      ...rows.map((row) => String(row[column] ?? "").length),
    ),
  );

  const render = (values: string[]) =>
    values.map((value, index) => value.padEnd(widths[index] ?? value.length)).join("  ");

  process.stdout.write(`${render(columns)}\n`);
  process.stdout.write(`${render(widths.map((width) => "-".repeat(width)))}\n`);
  for (const row of rows) {
    process.stdout.write(
      `${render(columns.map((column) => String(row[column] ?? "")))}\n`,
    );
  }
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
