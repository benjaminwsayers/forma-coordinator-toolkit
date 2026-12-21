import { countByStatus } from "../core/aps/api.js";
import type { IssueSummary, IssueTypeSummary, StatusCounts } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

const CLOSED_ISSUE_STATUSES = new Set(["closed", "void"]);

export interface IssueListOptions {
  open?: boolean;
  overdue?: boolean;
  status?: string;
  assignee?: string;
  now?: Date;
}

export interface IssueListResult {
  projectId: string;
  summary: StatusCounts;
  issues: IssueSummary[];
}

export async function listIssues(
  context: ToolContext,
  projectId: string,
  options: IssueListOptions = {},
): Promise<IssueListResult> {
  const [issues, issueTypes] = await Promise.all([
    context.api.listIssues(projectId, {
      status: options.status,
      assignedTo: options.assignee,
    }),
    context.api.listIssueTypes(projectId),
  ]);

  const now = options.now ?? new Date();
  const enriched = issues
    .map((issue) => attachIssueDetails(issue, issueTypes, now))
    .filter((issue) => matchesIssueFilters(issue, options));

  return {
    projectId,
    summary: countByStatus(enriched),
    issues: enriched,
  };
}

export function isIssueOpen(status: string): boolean {
  return !CLOSED_ISSUE_STATUSES.has(status.trim().toLowerCase());
}

export function isIssueOverdue(
  issue: { status: string; dueDate?: string },
  now: Date,
): boolean {
  if (!isIssueOpen(issue.status) || !issue.dueDate) {
    return false;
  }
  return calendarDate(issue.dueDate) < calendarDate(now.toISOString());
}

function attachIssueDetails(
  issue: IssueSummary,
  issueTypes: IssueTypeSummary[],
  now: Date,
): IssueSummary {
  const issueType = issue.issueTypeId
    ? issueTypes.find((item) => item.id === issue.issueTypeId)
    : undefined;
  const subtype = issue.issueSubtypeId
    ? (
        issueType?.subtypes.find((item) => item.id === issue.issueSubtypeId)
        ?? issueTypes
          .flatMap((item) => item.subtypes)
          .find((item) => item.id === issue.issueSubtypeId)
      )
    : undefined;

  return {
    ...issue,
    type: issueType?.title,
    subtype: subtype?.title,
    overdue: isIssueOverdue(issue, now),
  };
}

function matchesIssueFilters(issue: IssueSummary, options: IssueListOptions): boolean {
  if (options.status && issue.status.toLowerCase() !== options.status.toLowerCase()) {
    return false;
  }
  if (options.assignee && issue.assignedTo !== options.assignee) {
    return false;
  }
  if (options.open && !isIssueOpen(issue.status)) {
    return false;
  }
  if (options.overdue && !issue.overdue) {
    return false;
  }
  return true;
}

function calendarDate(value: string): string {
  return value.slice(0, 10);
}
