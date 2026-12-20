import type { ProjectSummary } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export async function listProjects(
  context: ToolContext,
  hubId: string,
): Promise<ProjectSummary[]> {
  return context.api.listProjects(hubId);
}
