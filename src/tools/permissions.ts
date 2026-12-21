import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildPermissionMatrix,
  matrixTable,
} from "../core/aps/permissions.js";
import type {
  FolderNode,
  FolderPermissionRow,
  PermissionMatrix,
  PermissionSubject,
} from "../core/aps/types.js";
import { toCsv, toXlsx, type TabularSheet } from "../core/export.js";
import type { ToolContext } from "./types.js";

export interface PermissionAudit {
  projectId: string;
  folderCount: number;
  permissionCount: number;
  explicitCount: number;
  inheritedCount: number;
  tree: FolderNode[];
  folders: Array<{ id: string; name: string; path: string }>;
  subjects: PermissionSubject[];
  rows: FolderPermissionRow[];
  matrix: PermissionMatrix;
}

export interface PermissionAuditExport {
  jsonPath: string;
  csvPath: string;
  xlsxPath: string;
}

export async function auditPermissions(
  context: ToolContext,
  input: { hubId: string; projectId: string; maxDepth?: number },
): Promise<PermissionAudit> {
  const result = await context.api.auditPermissions(input);
  const matrix = buildPermissionMatrix(result.folders, result.rows);
  return {
    projectId: input.projectId,
    folderCount: result.folders.length,
    permissionCount: result.rows.length,
    explicitCount: result.rows.filter((row) => row.grant !== "inherited").length,
    inheritedCount: result.rows.filter((row) => row.grant !== "explicit").length,
    tree: result.tree,
    folders: result.folders,
    subjects: matrix.subjects,
    rows: result.rows,
    matrix,
  };
}

export function permissionAuditJson(audit: PermissionAudit): string {
  return `${JSON.stringify(audit, null, 2)}\n`;
}

export function permissionAuditCsv(audit: PermissionAudit): string {
  const table = matrixTable(audit.matrix);
  return toCsv({
    name: "Matrix",
    columns: table.columns,
    rows: table.rows,
  });
}

export function permissionAuditXlsx(audit: PermissionAudit): Buffer {
  return toXlsx(permissionAuditSheets(audit));
}

export function permissionAuditSheets(audit: PermissionAudit): TabularSheet[] {
  const table = matrixTable(audit.matrix);
  return [
    {
      name: "Matrix",
      columns: table.columns,
      rows: table.rows,
    },
    {
      name: "Grants",
      columns: [
        "folderPath",
        "folderId",
        "subjectType",
        "subjectId",
        "name",
        "email",
        "grant",
        "explicitLevel",
        "inheritedLevel",
        "effectiveLevel",
        "explicitActions",
        "inheritedActions",
        "effectiveActions",
      ],
      rows: audit.rows.map((row) => ({
        folderPath: row.folderPath,
        folderId: row.folderId,
        subjectType: row.subjectType,
        subjectId: row.subjectId,
        name: row.name,
        email: row.email ?? "",
        grant: row.grant,
        explicitLevel: row.explicitLevel,
        inheritedLevel: row.inheritedLevel,
        effectiveLevel: row.effectiveLevel,
        explicitActions: row.explicitActions.join(" "),
        inheritedActions: row.inheritedActions.join(" "),
        effectiveActions: row.effectiveActions.join(" "),
      })),
    },
  ];
}

export function writePermissionAuditExports(
  audit: PermissionAudit,
  outputDir: string,
): PermissionAuditExport {
  mkdirSync(outputDir, { recursive: true });
  const jsonPath = join(outputDir, "folder-permissions.json");
  const csvPath = join(outputDir, "folder-permissions.csv");
  const xlsxPath = join(outputDir, "folder-permissions.xlsx");
  writeFileSync(jsonPath, permissionAuditJson(audit));
  writeFileSync(csvPath, permissionAuditCsv(audit));
  writeFileSync(xlsxPath, permissionAuditXlsx(audit));
  return { jsonPath, csvPath, xlsxPath };
}
