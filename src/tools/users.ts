import { ApsHttpError } from "../core/errors.js";
import type {
  CompanySummary,
  ProjectUserSummary,
  UserRoleSummary,
} from "../core/aps/types.js";
import type { TabularSheet } from "../core/export.js";
import { toAccAccountId, toAccProjectId } from "../core/ids.js";
import {
  ADMIN_READ_CONCURRENCY,
  createAdminReadLimiter,
  mapPool,
  type SlidingWindowRateLimiter,
} from "../core/rate-limit.js";
import type { ToolContext } from "./types.js";

export type AuditUserStatus = "active" | "pending" | "disabled";
export type UserFlag = "" | "PENDING" | "INACTIVE";

export interface AuditedProjectUser {
  id: string;
  name: string;
  email: string;
  status: AuditUserStatus;
  sourceStatus: string;
  flag: UserFlag;
  companyId: string | null;
  companyName: string;
  roles: Array<{ id: string; name: string }>;
  projectAdmin: boolean;
  accessLevels?: ProjectUserSummary["accessLevels"];
  products: ProjectUserSummary["products"];
}

export interface ProjectUsersAudit {
  projectId: string;
  hubId?: string;
  total: number;
  summary: {
    active: number;
    pending: number;
    disabled: number;
    projectAdmins: number;
    flagged: number;
  };
  companies: CompanySummary[];
  users: AuditedProjectUser[];
}

export interface ProjectUsersAuditOptions {
  hubId?: string;
  limiter?: SlidingWindowRateLimiter;
  concurrency?: number;
}

export async function exportProjectUsers(
  context: ToolContext,
  projectId: string,
  options: ProjectUsersAuditOptions = {},
): Promise<ProjectUsersAudit> {
  const limiter = options.limiter ?? createAdminReadLimiter();
  const concurrency = options.concurrency ?? ADMIN_READ_CONCURRENCY;
  const accProjectId = toAccProjectId(projectId);

  await limiter.acquire();
  const users = await context.api.listProjectUsers(projectId);

  const hubId = await resolveHubId(context, projectId, options.hubId, limiter);
  const companies = await loadCompanies(context, projectId, hubId, users, limiter);
  const companyNames = new Map(companies.map((company) => [company.id, company.name]));
  const inferredRoleNames = collectRoleNames(users);

  const auditedUsers = await mapPool(users, concurrency, async (user) => {
    const roles = await resolveUserRoles({
      context,
      limiter,
      hubId,
      projectId: accProjectId,
      user,
      inferredRoleNames,
    });
    return toAuditedUser(user, roles, companyNames);
  });

  auditedUsers.sort((left, right) => left.name.localeCompare(right.name) || left.email.localeCompare(right.email));

  return {
    projectId,
    hubId,
    total: auditedUsers.length,
    summary: summarizeUsers(auditedUsers),
    companies,
    users: auditedUsers,
  };
}

export function usersAuditSheets(audit: ProjectUsersAudit): TabularSheet[] {
  return [
    {
      name: "Users",
      columns: [
        "name",
        "email",
        "company",
        "roles",
        "status",
        "flag",
        "projectAdmin",
      ],
      rows: audit.users.map((user) => ({
        name: user.name,
        email: user.email,
        company: user.companyName,
        roles: user.roles.map((role) => role.name || role.id).join(", "),
        status: user.status,
        flag: user.flag,
        projectAdmin: user.projectAdmin,
      })),
    },
    {
      name: "Companies",
      columns: ["id", "name", "trade", "status"],
      rows: audit.companies.map((company) => ({
        id: company.id,
        name: company.name,
        trade: company.trade,
        status: company.status,
      })),
    },
  ];
}

async function resolveHubId(
  context: ToolContext,
  projectId: string,
  hubId: string | undefined,
  limiter: SlidingWindowRateLimiter,
): Promise<string | undefined> {
  if (hubId) {
    return toAccAccountId(hubId);
  }
  try {
    await limiter.acquire();
    const project = await context.api.getProject(projectId);
    return project.accountId ? toAccAccountId(project.accountId) : undefined;
  } catch (error) {
    if (isIgnorableReadError(error)) {
      return undefined;
    }
    throw error;
  }
}

async function loadCompanies(
  context: ToolContext,
  projectId: string,
  hubId: string | undefined,
  users: ProjectUserSummary[],
  limiter: SlidingWindowRateLimiter,
): Promise<CompanySummary[]> {
  const byId = new Map<string, CompanySummary>();

  await limiter.acquire();
  const projectCompanies = await context.api.listProjectCompanies(projectId);
  if (projectCompanies) {
    for (const company of projectCompanies) {
      byId.set(company.id, company);
    }
  }

  const accountNames = new Map<string, CompanySummary>();
  if (hubId) {
    try {
      await limiter.acquire();
      const accountCompanies = await context.api.listAccountCompanies(hubId);
      for (const company of accountCompanies) {
        accountNames.set(company.id, company);
        const existing = byId.get(company.id);
        if (existing) {
          byId.set(company.id, {
            id: company.id,
            name: company.name || existing.name || company.id,
            trade: company.trade ?? existing.trade,
            status: company.status ?? existing.status,
          });
        }
      }
    } catch (error) {
      if (!isIgnorableReadError(error)) {
        throw error;
      }
    }
  }

  for (const user of users) {
    if (!user.companyId) {
      continue;
    }
    const existing = byId.get(user.companyId) ?? accountNames.get(user.companyId);
    const name = existing?.name || user.companyName || user.companyId;
    byId.set(user.companyId, {
      id: user.companyId,
      name,
      trade: existing?.trade,
      status: existing?.status,
    });
  }

  return [...byId.values()].sort((left, right) => left.name.localeCompare(right.name));
}

async function resolveUserRoles(input: {
  context: ToolContext;
  limiter: SlidingWindowRateLimiter;
  hubId?: string;
  projectId: string;
  user: ProjectUserSummary;
  inferredRoleNames: Map<string, string>;
}): Promise<Array<{ id: string; name: string }>> {
  const merged = new Map<string, { id: string; name: string }>();

  for (const role of input.user.roles) {
    if (!role.id && !role.name) {
      continue;
    }
    merged.set(role.id || role.name, {
      id: role.id,
      name: role.name || input.inferredRoleNames.get(role.id) || role.id,
    });
  }

  for (const roleId of input.user.roleIds ?? []) {
    if (!merged.has(roleId)) {
      merged.set(roleId, {
        id: roleId,
        name: input.inferredRoleNames.get(roleId) || roleId,
      });
    }
  }

  if (input.hubId) {
    try {
      await input.limiter.acquire();
      const remoteRoles = await input.context.api.listUserRoles(
        input.hubId,
        input.user.id,
        input.projectId,
      );
      for (const role of remoteRoles.filter((item) => roleAppliesToProject(item, input.projectId))) {
        merged.set(role.id, {
          id: role.id,
          name: role.name || merged.get(role.id)?.name || input.inferredRoleNames.get(role.id) || role.id,
        });
      }
    } catch (error) {
      if (!isIgnorableReadError(error)) {
        throw error;
      }
    }
  }

  return [...merged.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function toAuditedUser(
  user: ProjectUserSummary,
  roles: Array<{ id: string; name: string }>,
  companyNames: Map<string, string>,
): AuditedProjectUser {
  const sourceStatus = (user.status ?? "active").toLowerCase();
  const status = normalizeStatus(sourceStatus);
  const companyId = user.companyId ?? null;
  const companyName =
    (companyId ? companyNames.get(companyId) : undefined)
    || user.companyName
    || "";

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status,
    sourceStatus,
    flag: flagForStatus(status),
    companyId,
    companyName,
    roles,
    projectAdmin: Boolean(user.accessLevels?.projectAdmin),
    accessLevels: user.accessLevels,
    products: user.products,
  };
}

export function normalizeStatus(status: string): AuditUserStatus {
  switch (status) {
    case "pending":
      return "pending";
    case "disabled":
    case "deleted":
    case "inactive":
      return "disabled";
    case "active":
    default:
      return "active";
  }
}

export function flagForStatus(status: AuditUserStatus): UserFlag {
  switch (status) {
    case "pending":
      return "PENDING";
    case "disabled":
      return "INACTIVE";
    case "active":
      return "";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function summarizeUsers(users: AuditedProjectUser[]): ProjectUsersAudit["summary"] {
  return {
    active: users.filter((user) => user.status === "active").length,
    pending: users.filter((user) => user.status === "pending").length,
    disabled: users.filter((user) => user.status === "disabled").length,
    projectAdmins: users.filter((user) => user.projectAdmin).length,
    flagged: users.filter((user) => user.flag !== "").length,
  };
}

function collectRoleNames(users: ProjectUserSummary[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const user of users) {
    for (const role of user.roles) {
      if (role.id && role.name) {
        names.set(role.id, role.name);
      }
    }
  }
  return names;
}

function roleAppliesToProject(role: UserRoleSummary, projectId: string): boolean {
  if (role.projectIds.length === 0) {
    return true;
  }
  return role.projectIds.some((id) => toAccProjectId(id) === projectId);
}

function isIgnorableReadError(error: unknown): boolean {
  return error instanceof ApsHttpError && (error.status === 403 || error.status === 404);
}
