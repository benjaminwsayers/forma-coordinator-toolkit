import type { CompanySummary, ProjectUserSummary } from "./types.js";

export interface SubjectDirectory {
  users: Map<string, { name: string; email?: string }>;
  companies: Map<string, string>;
  roles: Map<string, string>;
}

export function buildSubjectDirectory(
  users: ProjectUserSummary[],
  companies: CompanySummary[] = [],
): SubjectDirectory {
  const directory: SubjectDirectory = {
    users: new Map(),
    companies: new Map(),
    roles: new Map(),
  };

  for (const company of companies) {
    if (company.id && company.name) {
      directory.companies.set(company.id, company.name);
    }
  }

  for (const user of users) {
    if (user.id) {
      directory.users.set(user.id, {
        name: user.name || user.email || user.id,
        email: user.email || undefined,
      });
    }
    if (user.companyId && user.companyName && !directory.companies.has(user.companyId)) {
      directory.companies.set(user.companyId, user.companyName);
    }
    for (const role of user.roles) {
      if (role.id && role.name) {
        directory.roles.set(role.id, role.name);
      }
    }
  }

  return directory;
}

export function resolveSubjectName(input: {
  subjectType: string;
  subjectId: string;
  apiName?: string;
  autodeskId?: string;
  directory: SubjectDirectory;
}): string {
  const apiName = input.apiName?.trim() ?? "";
  if (apiName.length > 0) {
    return apiName;
  }

  switch (input.subjectType) {
    case "USER": {
      const byId = input.directory.users.get(input.subjectId);
      if (byId?.name) {
        return byId.name;
      }
      if (input.autodeskId) {
        const byAutodeskId = input.directory.users.get(input.autodeskId);
        if (byAutodeskId?.name) {
          return byAutodeskId.name;
        }
      }
      return input.subjectId;
    }
    case "COMPANY":
      return input.directory.companies.get(input.subjectId) ?? input.subjectId;
    case "ROLE":
      return input.directory.roles.get(input.subjectId) ?? input.subjectId;
    default:
      return input.subjectId;
  }
}

export function resolveSubjectEmail(input: {
  subjectType: string;
  subjectId: string;
  apiEmail?: string;
  directory: SubjectDirectory;
}): string | undefined {
  if (input.apiEmail?.trim()) {
    return input.apiEmail.trim();
  }
  if (input.subjectType !== "USER") {
    return undefined;
  }
  return input.directory.users.get(input.subjectId)?.email;
}

export function subjectKey(subjectType: string, subjectId: string): string {
  return `${subjectType}:${subjectId}`;
}
