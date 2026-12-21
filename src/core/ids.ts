const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toAccProjectId(projectId: string): string {
  return projectId.startsWith("b.") ? projectId.slice(2) : projectId;
}

export function toAccAccountId(accountId: string): string {
  return accountId.startsWith("b.") ? accountId.slice(2) : accountId;
}

export function toAccountId(hubId: string): string {
  return toAccAccountId(hubId);
}

export function toDataManagementHubId(hubId: string): string {
  return toDataManagementProjectId(hubId);
}

export function toDataManagementProjectId(projectId: string): string {
  return projectId.startsWith("b.") ? projectId : `b.${projectId}`;
}

export function looksLikeProjectId(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.startsWith("b.") && trimmed.length > 2) {
    return true;
  }
  return UUID_PATTERN.test(trimmed);
}

export function encodePathSegment(value: string): string {
  return encodeURIComponent(value);
}
