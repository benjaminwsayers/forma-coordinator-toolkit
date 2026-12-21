export function toAccProjectId(projectId: string): string {
  return projectId.startsWith("b.") ? projectId.slice(2) : projectId;
}

export function toAccAccountId(accountId: string): string {
  return accountId.startsWith("b.") ? accountId.slice(2) : accountId;
}

export function toDataManagementProjectId(projectId: string): string {
  return projectId.startsWith("b.") ? projectId : `b.${projectId}`;
}

export function encodePathSegment(value: string): string {
  return encodeURIComponent(value);
}
