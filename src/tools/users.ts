import type { ProjectUserSummary } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export interface ProjectUsersExport {
  projectId: string;
  total: number;
  users: ProjectUserSummary[];
}

export async function exportProjectUsers(
  context: ToolContext,
  projectId: string,
): Promise<ProjectUsersExport> {
  const users = await context.api.listProjectUsers(projectId);
  return {
    projectId,
    total: users.length,
    users,
  };
}
