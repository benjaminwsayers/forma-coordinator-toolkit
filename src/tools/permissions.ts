import type { FolderPermissionRow } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export interface PermissionAudit {
  projectId: string;
  folderCount: number;
  permissionCount: number;
  rows: FolderPermissionRow[];
}

export async function auditPermissions(
  context: ToolContext,
  input: { hubId: string; projectId: string; maxDepth?: number },
): Promise<PermissionAudit> {
  const rows = await context.api.auditPermissions(input);
  const folderCount = new Set(rows.map((row) => row.folderId)).size;
  return {
    projectId: input.projectId,
    folderCount,
    permissionCount: rows.length,
    rows,
  };
}
