import { APS_USERINFO_URL } from "../config.js";
import type { ApsHttpClient } from "../http.js";
import { ApsHttpError } from "../errors.js";
import {
  encodePathSegment,
  toAccAccountId,
  toAccProjectId,
  toDataManagementProjectId,
} from "../ids.js";
import type {
  AccProjectDetails,
  CompanySummary,
  FolderNode,
  FolderPermissionRow,
  HubSummary,
  IssueSummary,
  JsonApiResource,
  ProjectSummary,
  ProjectUserSummary,
  ReviewSummary,
  StatusCounts,
  UserRoleSummary,
} from "./types.js";

export class FormaApi {
  constructor(private readonly http: ApsHttpClient) {}

  async whoami(): Promise<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(APS_USERINFO_URL);
  }

  async listHubs(): Promise<HubSummary[]> {
    const hubs = await this.http.getJsonApiPages<JsonApiResource>("/project/v1/hubs");
    return hubs.map((hub) => ({
      id: hub.id,
      name: hub.attributes?.name ?? hub.id,
      region: hub.attributes?.region,
      type: hub.attributes?.extension?.type,
    }));
  }

  async listProjects(hubId: string): Promise<ProjectSummary[]> {
    const projects = await this.http.getJsonApiPages<JsonApiResource>(
      `/project/v1/hubs/${encodePathSegment(hubId)}/projects`,
    );
    return projects.map((project) => ({
      id: project.id,
      name: project.attributes?.name ?? project.id,
      status: project.attributes?.status,
      hubId,
    }));
  }

  async getProject(projectId: string): Promise<AccProjectDetails> {
    const accProjectId = toAccProjectId(projectId);
    const project = await this.http.get<Record<string, unknown>>(
      `/construction/admin/v1/projects/${encodePathSegment(accProjectId)}`,
    );
    return {
      id: String(project.id ?? accProjectId),
      name: optionalString(project.name),
      accountId: optionalString(project.accountId),
    };
  }

  async listProjectUsers(projectId: string): Promise<ProjectUserSummary[]> {
    const accProjectId = toAccProjectId(projectId);
    const path = `/construction/admin/v1/projects/${encodePathSegment(accProjectId)}/users`;
    let users: Array<Record<string, unknown>>;
    try {
      users = await this.http.getOffsetPages<Record<string, unknown>>(
        path,
        {
          limit: 200,
          "filter[status]": "active,pending,disabled,deleted",
        },
        200,
      );
    } catch (error) {
      if (!(error instanceof ApsHttpError) || error.status !== 400) {
        throw error;
      }
      users = await this.http.getOffsetPages<Record<string, unknown>>(
        path,
        {
          limit: 200,
          "filter[status]": "active,pending,deleted",
        },
        200,
      );
    }

    return users.map((user) => mapProjectUser(user));
  }

  async listProjectCompanies(projectId: string): Promise<CompanySummary[] | undefined> {
    const accProjectId = toAccProjectId(projectId);
    const path = `/construction/admin/v1/projects/${encodePathSegment(accProjectId)}/companies`;
    try {
      const firstPage = await this.http.get<unknown>(path, { limit: 200, offset: 0 });
      if (Array.isArray(firstPage)) {
        return readCompanyPayload(firstPage);
      }
      if (!isRecord(firstPage)) {
        return [];
      }

      const companies = readCompanyPayload(firstPage);
      const total = isRecord(firstPage.pagination)
        && typeof firstPage.pagination.totalResults === "number"
        ? firstPage.pagination.totalResults
        : companies.length;
      let offset = companies.length;
      while (offset < total) {
        const page = await this.http.get<unknown>(path, { limit: 200, offset });
        const next = readCompanyPayload(page);
        if (next.length === 0) {
          break;
        }
        companies.push(...next);
        offset += next.length;
      }
      return companies;
    } catch (error) {
      if (error instanceof ApsHttpError && (error.status === 404 || error.status === 403)) {
        return undefined;
      }
      throw error;
    }
  }

  async listAccountCompanies(accountId: string): Promise<CompanySummary[]> {
    const accAccountId = toAccAccountId(accountId);
    const companies = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/admin/v1/accounts/${encodePathSegment(accAccountId)}/companies`,
      { limit: 200, "filter[status]": "all" },
      200,
    );
    return companies.map((company) => mapCompany(company));
  }

  async listUserRoles(
    accountId: string,
    userId: string,
    projectId?: string,
  ): Promise<UserRoleSummary[]> {
    const accAccountId = toAccAccountId(accountId);
    const query: Record<string, string | number> = { limit: 200 };
    if (projectId) {
      query["filter[projectId]"] = toAccProjectId(projectId);
    }
    const roles = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/admin/v1/accounts/${encodePathSegment(accAccountId)}/users/${encodePathSegment(userId)}/roles`,
      query,
      200,
    );
    return roles.map((role) => ({
      id: String(role.id ?? ""),
      name: String(role.name ?? ""),
      status: optionalString(role.status),
      projectIds: stringArray(role.projectIds),
    }));
  }

  async listTopFolders(hubId: string, projectId: string): Promise<JsonApiResource[]> {
    const dmProjectId = toDataManagementProjectId(projectId);
    return this.http.getJsonApiPages<JsonApiResource>(
      `/project/v1/hubs/${encodePathSegment(hubId)}/projects/${encodePathSegment(dmProjectId)}/topFolders`,
    );
  }

  async listFolderContents(
    projectId: string,
    folderId: string,
  ): Promise<JsonApiResource[]> {
    const dmProjectId = toDataManagementProjectId(projectId);
    return this.http.getJsonApiPages<JsonApiResource>(
      `/data/v1/projects/${encodePathSegment(dmProjectId)}/folders/${encodePathSegment(folderId)}/contents`,
      { "page[limit]": 200 },
    );
  }

  async getFolderTree(input: {
    hubId: string;
    projectId: string;
    maxDepth?: number;
    maxFolders?: number;
  }): Promise<FolderNode[]> {
    const maxDepth = input.maxDepth ?? 12;
    const maxFolders = input.maxFolders ?? 2000;
    const topFolders = await this.listTopFolders(input.hubId, input.projectId);
    const roots: FolderNode[] = [];
    const folderCount = { value: 0 };

    for (const folder of topFolders.filter((item) => item.type === "folders")) {
      folderCount.value += 1;
      if (folderCount.value > maxFolders) {
        break;
      }
      roots.push(
        await this.walkFolder({
          projectId: input.projectId,
          folder,
          parentPath: "",
          depth: 1,
          maxDepth,
          maxFolders,
          folderCount,
        }),
      );
    }

    return roots;
  }

  async getFolderPermissions(
    projectId: string,
    folderId: string,
  ): Promise<Array<Record<string, unknown>>> {
    const accProjectId = toAccProjectId(projectId);
    const payload = await this.http.get<unknown>(
      `/bim360/docs/v1/projects/${encodePathSegment(accProjectId)}/folders/${encodePathSegment(folderId)}/permissions`,
    );
    if (Array.isArray(payload)) {
      return payload as Array<Record<string, unknown>>;
    }
    if (isRecord(payload) && Array.isArray(payload.results)) {
      return payload.results as Array<Record<string, unknown>>;
    }
    return [];
  }

  async auditPermissions(input: {
    hubId: string;
    projectId: string;
    maxDepth?: number;
    maxFolders?: number;
  }): Promise<FolderPermissionRow[]> {
    const tree = await this.getFolderTree(input);
    const rows: FolderPermissionRow[] = [];

    for (const folder of flattenFolders(tree)) {
      const permissions = await this.getFolderPermissions(input.projectId, folder.id);
      for (const permission of permissions) {
        rows.push({
          folderId: folder.id,
          folderPath: folder.path,
          subjectId: String(permission.subjectId ?? ""),
          subjectType: String(permission.subjectType ?? ""),
          name: String(permission.name ?? ""),
          email: optionalString(permission.email),
          actions: stringArray(permission.actions),
          inheritActions: stringArray(permission.inheritActions),
        });
      }
    }

    return rows;
  }

  async listReviews(projectId: string): Promise<ReviewSummary[]> {
    const reviews = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/reviews/v1/projects/${encodePathSegment(projectId)}/reviews`,
      { limit: 50 },
      50,
    );
    return reviews.map((review) => ({
      id: String(review.id ?? ""),
      name: String(review.name ?? ""),
      status: String(review.status ?? "UNKNOWN"),
      sequenceId: optionalNumber(review.sequenceId),
      createdAt: optionalString(review.createdAt),
      finishedAt: optionalString(review.finishedAt),
    }));
  }

  async listIssues(projectId: string): Promise<IssueSummary[]> {
    const accProjectId = toAccProjectId(projectId);
    const issues = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/issues/v1/projects/${encodePathSegment(accProjectId)}/issues`,
      { limit: 100 },
      100,
    );
    return issues.map((issue) => ({
      id: String(issue.id ?? ""),
      displayId: optionalNumber(issue.displayId),
      title: String(issue.title ?? ""),
      status: String(issue.status ?? "unknown"),
      assignedTo: optionalString(issue.assignedTo),
      dueDate: optionalString(issue.dueDate),
    }));
  }

  private async walkFolder(input: {
    projectId: string;
    folder: JsonApiResource;
    parentPath: string;
    depth: number;
    maxDepth: number;
    maxFolders: number;
    folderCount: { value: number };
  }): Promise<FolderNode> {
    const name = input.folder.attributes?.displayName
      ?? input.folder.attributes?.name
      ?? input.folder.id;
    const path = `${input.parentPath}/${name}`;
    const node: FolderNode = {
      id: input.folder.id,
      name,
      path,
      children: [],
    };

    if (input.depth >= input.maxDepth) {
      return node;
    }

    const contents = await this.listFolderContents(input.projectId, input.folder.id);
    for (const child of contents.filter((item) => item.type === "folders")) {
      input.folderCount.value += 1;
      if (input.folderCount.value > input.maxFolders) {
        break;
      }
      node.children.push(
        await this.walkFolder({
          ...input,
          folder: child,
          parentPath: path,
          depth: input.depth + 1,
        }),
      );
    }

    return node;
  }
}

export function countByStatus(items: Array<{ status: string }>): StatusCounts {
  const byStatus: Record<string, number> = {};
  for (const item of items) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
  }
  return { total: items.length, byStatus };
}

export function flattenFolders(nodes: FolderNode[]): FolderNode[] {
  const result: FolderNode[] = [];
  const visit = (node: FolderNode) => {
    result.push(node);
    for (const child of node.children) {
      visit(child);
    }
  };
  for (const node of nodes) {
    visit(node);
  }
  return result;
}

function mapProjectUser(user: Record<string, unknown>): ProjectUserSummary {
  return {
    id: String(user.id ?? ""),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    status: optionalString(user.status),
    companyId: optionalNullableString(user.companyId),
    companyName: optionalNullableString(user.companyName),
    roleIds: stringArray(user.roleIds),
    roles: Array.isArray(user.roles)
      ? user.roles.map((role) => {
          const item = role as { id?: string; name?: string };
          return { id: String(item.id ?? ""), name: String(item.name ?? "") };
        })
      : [],
    accessLevels: isRecord(user.accessLevels)
      ? {
          accountAdmin: Boolean(user.accessLevels.accountAdmin),
          projectAdmin: Boolean(user.accessLevels.projectAdmin),
          executive: Boolean(user.accessLevels.executive),
        }
      : undefined,
    products: Array.isArray(user.products)
      ? user.products.map((product) => {
          const item = product as { key?: string; access?: string };
          return { key: String(item.key ?? ""), access: String(item.access ?? "") };
        })
      : [],
  };
}

function mapCompany(company: Record<string, unknown>): CompanySummary {
  return {
    id: String(company.id ?? ""),
    name: String(company.name ?? company.id ?? ""),
    trade: optionalString(company.trade),
    status: optionalString(company.status),
  };
}

function readCompanyPayload(payload: unknown): CompanySummary[] {
  if (Array.isArray(payload)) {
    return payload
      .filter((item): item is Record<string, unknown> => isRecord(item))
      .map((company) => mapCompany(company));
  }
  if (isRecord(payload) && Array.isArray(payload.results)) {
    return payload.results
      .filter((item): item is Record<string, unknown> => isRecord(item))
      .map((company) => mapCompany(company));
  }
  return [];
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function optionalNullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  return optionalString(value);
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
