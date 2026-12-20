import type { FolderNode } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export async function getFolderTree(
  context: ToolContext,
  input: { hubId: string; projectId: string; maxDepth?: number },
): Promise<FolderNode[]> {
  return context.api.getFolderTree(input);
}
