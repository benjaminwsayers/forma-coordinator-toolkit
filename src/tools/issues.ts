import { countByStatus } from "../core/aps/api.js";
import type { IssueSummary, StatusCounts } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export interface IssueListResult {
  projectId: string;
  summary: StatusCounts;
  issues: IssueSummary[];
}

export async function listIssues(
  context: ToolContext,
  projectId: string,
): Promise<IssueListResult> {
  const issues = await context.api.listIssues(projectId);
  return {
    projectId,
    summary: countByStatus(issues),
    issues,
  };
}
