import { APS_USERINFO_URL } from "../config.js";
import { ApsHttpError } from "../errors.js";
import type { ApsHttpClient, QueryValue } from "../http.js";
import {
  encodePathSegment,
  toAccAccountId,
  toAccProjectId,
  toAccountId,
  toDataManagementHubId,
  toDataManagementProjectId,
} from "../ids.js";
import { normalizePermissionRow } from "./permissions.js";
import { buildSubjectDirectory } from "./subjects.js";
import type {
  AccProjectDetails,
  CompanySummary,
  FolderNode,
  FolderPermissionAudit,
  FolderPermissionRow,
  HubInspection,
  HubListFilters,
  HubSummary,
  HubWarning,
  IssueSummary,
  IssueTypeSummary,
  JsonApiResource,
  ProjectListFilters,
  ProjectSummary,
  ProjectUserSummary,
  ReviewSummary,
  ReviewWorkflowSummary,
  StatusCounts,
  UserRoleSummary,
} from "./types.js";

export class FormaApi {
  constructor(private readonly http: ApsHttpClient) {}

  async whoami(): Promise<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(APS_USERINFO_URL);
  }

  async listHubs(filters: HubListFilters = {}): Promise<HubSummary[]> {
    const inspection = await this.inspectHubs();
    return inspection.hubs.filter((hub) => matchesName(hub.name, filters.name));
  }

  async inspectHubs(): Promise<HubInspection> {
    const hubs: HubSummary[] = [];
    const warnings: HubWarning[] = [];
    let nextPath: string | undefined = "/project/v1/hubs";
    let nextQuery: Record<string, string> | undefined;
    let guard = 0;

    while (nextPath) {
      guard += 1;
      if (guard > 500) {
        break;
      }

      const page: JsonApiHubPage = await this.http.get<JsonApiHubPage>(
        nextPath,
        nextQuery,
      );
      for (const hub of page.data ?? []) {
        hubs.push({
          id: hub.id,
          name: hub.attributes?.name ?? hub.id,
          region: hub.attributes?.region,
          type: hub.attributes?.extension?.type,
        });
      }
      for (const warning of page.meta?.warnings ?? []) {
        warnings.push({
          httpStatus: warning.HttpStatusCode,
          title: warning.Title,
          detail: warning.Detail,
        });
      }

      const nextHref = readNextHref(page.links?.next);
      if (!nextHref) {
        break;
      }
      nextPath = nextHref;
      nextQuery = undefined;
    }

    return { hubs, warnings };
  }

  async listProjects(
    hubId: string,
    filters: ProjectListFilters = {},
  ): Promise<ProjectSummary[]> {
    const normalizedHubId = toDataManagementHubId(hubId);
    const headers = await this.regionHeadersForHub(normalizedHubId);
    const dataManagementProjects = await this.listDataManagementProjects(
      normalizedHubId,
      headers,
    );

    let adminProjects: ProjectSummary[] = [];
    try {
      adminProjects = await this.listAdminProjects(
        normalizedHubId,
        {
          ...filters,
          classification: filters.classification ?? "production,sample",
        },
        headers,
      );
    } catch (error) {
      if (!isAdminListUnavailable(error)) {
        throw error;
      }
    }

    const merged = mergeProjectLists(
      normalizedHubId,
      dataManagementProjects,
      adminProjects,
    ).filter((project) => project.classification !== "template");

    return applyProjectFilters(merged, filters);
  }

  async listProjectTemplates(
    hubId: string,
    filters: ProjectListFilters = {},
  ): Promise<ProjectSummary[]> {
    const normalizedHubId = toDataManagementHubId(hubId);
    const headers = await this.regionHeadersForHub(normalizedHubId);
    const templates = await this.listAdminProjects(
      normalizedHubId,
      {
        ...filters,
        classification: "template",
      },
      headers,
    );
    return applyProjectFilters(templates, { ...filters, classification: "template" });
  }

  async listProjectsForResolve(hubId: string): Promise<ProjectSummary[]> {
    const [projects, templates] = await Promise.all([
      this.listProjects(hubId),
      this.listProjectTemplates(hubId).catch((error: unknown) => {
        if (isAdminListUnavailable(error)) {
          return [] as ProjectSummary[];
        }
        throw error;
      }),
    ]);
    return [...projects, ...templates];
  }

  private async listDataManagementProjects(
    hubId: string,
    headers?: Record<string, string>,
  ): Promise<ProjectSummary[]> {
    const projects = await this.http.getJsonApiPages<JsonApiResource>(
      `/project/v1/hubs/${encodePathSegment(hubId)}/projects`,
      { "page[limit]": 200 },
      headers,
    );
    return projects.map((project) => ({
      id: toDataManagementProjectId(project.id),
      name: project.attributes?.name ?? project.id,
      status: project.attributes?.status,
      type: project.attributes?.extension?.data?.projectType
        ?? project.attributes?.extension?.type,
      hubId,
    }));
  }

  private async listAdminProjects(
    hubId: string,
    filters: ProjectListFilters,
    headers?: Record<string, string>,
  ): Promise<ProjectSummary[]> {
    const accountId = toAccountId(hubId);
    const query: Record<string, QueryValue> = {
      limit: 200,
      sort: "name",
    };
    if (filters.classification) {
      query["filter[classification]"] = filters.classification;
    }
    if (filters.status) {
      query["filter[status]"] = filters.status;
    }
    if (filters.name) {
      query["filter[name]"] = filters.name;
      query.filterTextMatch = "contains";
    }

    const projects = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/admin/v1/accounts/${encodePathSegment(accountId)}/projects`,
      query,
      200,
      headers,
    );

    return projects.map((project) => mapAdminProject(project, hubId));
  }

  private async regionHeadersForHub(
    hubId: string,
  ): Promise<Record<string, string> | undefined> {
    const hubs = await this.http.getJsonApiPages<JsonApiResource>("/project/v1/hubs");
    const hub = hubs.find((item) => item.id === hubId || item.id === toAccountId(hubId));
    return regionHeaders(hub?.attributes?.region);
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
  }): Promise<FolderPermissionAudit> {
    const tree = await this.getFolderTree(input);
    const folders = flattenFolders(tree);
    const directory = buildSubjectDirectory(
      await this.listProjectUsers(input.projectId),
      (await this.listProjectCompanies(input.projectId)) ?? [],
    );
    const rows: FolderPermissionRow[] = [];

    for (const folder of folders) {
      const permissions = await this.getFolderPermissions(input.projectId, folder.id);
      for (const permission of permissions) {
        const row = normalizePermissionRow({ folder, permission, directory });
        if (row) {
          rows.push(row);
        }
      }
    }

    return {
      tree,
      folders: folders.map((folder) => ({
        id: folder.id,
        name: folder.name,
        path: folder.path,
      })),
      rows,
    };
  }

  async listReviews(
    projectId: string,
    filters: { status?: string } = {},
  ): Promise<ReviewSummary[]> {
    const query: Record<string, QueryValue> = { limit: 50 };
    if (filters.status) {
      query["filter[status]"] = filters.status;
    }

    const reviews = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/reviews/v1/projects/${encodePathSegment(projectId)}/reviews`,
      query,
      50,
    );
    return reviews.map((review) => ({
      id: String(review.id ?? ""),
      name: String(review.name ?? ""),
      status: String(review.status ?? "UNKNOWN"),
      sequenceId: optionalNumber(review.sequenceId),
      workflowId: optionalString(review.workflowId),
      currentStepId: optionalString(review.currentStepId),
      currentStepDueDate: optionalString(review.currentStepDueDate),
      createdAt: optionalString(review.createdAt),
      updatedAt: optionalString(review.updatedAt),
      finishedAt: optionalString(review.finishedAt),
    }));
  }

  async listReviewWorkflows(projectId: string): Promise<ReviewWorkflowSummary[]> {
    const path =
      `/construction/reviews/v1/projects/${encodePathSegment(projectId)}/workflows`;
    const [active, inactive] = await Promise.all([
      this.http.getOffsetPages<Record<string, unknown>>(
        path,
        { limit: 50, "filter[status]": "ACTIVE" },
        50,
      ),
      this.http.getOffsetPages<Record<string, unknown>>(
        path,
        { limit: 50, "filter[status]": "INACTIVE" },
        50,
      ),
    ]);

    return [...active, ...inactive].map((workflow) => {
      const steps = Array.isArray(workflow.steps)
        ? workflow.steps.map((step) => {
            const item = isRecord(step) ? step : {};
            return {
              id: String(item.id ?? ""),
              name: String(item.name ?? item.id ?? ""),
              type: optionalString(item.type),
            };
          })
        : [];
      return {
        id: String(workflow.id ?? ""),
        name: String(workflow.name ?? ""),
        status: String(workflow.status ?? "UNKNOWN"),
        description: optionalString(workflow.description),
        stepCount: steps.length,
        steps,
        createdAt: optionalString(workflow.createdAt),
        updatedAt: optionalString(workflow.updatedAt),
      };
    });
  }

  async listIssues(
    projectId: string,
    filters: { status?: string; assignedTo?: string } = {},
  ): Promise<IssueSummary[]> {
    const accProjectId = toAccProjectId(projectId);
    const query: Record<string, QueryValue> = { limit: 100 };
    if (filters.status) {
      query["filter[status]"] = filters.status;
    }
    if (filters.assignedTo) {
      query["filter[assignedTo]"] = filters.assignedTo;
    }

    const issues = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/issues/v1/projects/${encodePathSegment(accProjectId)}/issues`,
      query,
      100,
    );
    return issues.map((issue) => ({
      id: String(issue.id ?? ""),
      displayId: optionalNumber(issue.displayId),
      title: String(issue.title ?? ""),
      status: String(issue.status ?? "unknown"),
      issueTypeId: optionalString(issue.issueTypeId),
      issueSubtypeId: optionalString(issue.issueSubtypeId),
      assignedTo: optionalString(issue.assignedTo),
      assignedToType: optionalString(issue.assignedToType),
      dueDate: optionalString(issue.dueDate),
    }));
  }

  async listIssueTypes(projectId: string): Promise<IssueTypeSummary[]> {
    const accProjectId = toAccProjectId(projectId);
    const types = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/issues/v1/projects/${encodePathSegment(accProjectId)}/issue-types`,
      { limit: 50, include: "subtypes" },
      50,
    );
    return types.map((issueType) => ({
      id: String(issueType.id ?? ""),
      title: String(issueType.title ?? issueType.id ?? ""),
      subtypes: Array.isArray(issueType.subtypes)
        ? issueType.subtypes.map((subtype) => {
            const item = isRecord(subtype) ? subtype : {};
            return {
              id: String(item.id ?? ""),
              title: String(item.title ?? item.id ?? ""),
            };
          })
        : [],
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

interface JsonApiHubPage {
  data?: JsonApiResource[];
  links?: {
    next?: { href?: string } | string;
  };
  meta?: {
    warnings?: Array<{
      HttpStatusCode?: string;
      Title?: string;
      Detail?: string;
    }>;
  };
}

function readNextHref(
  next: { href?: string } | string | undefined,
): string | undefined {
  if (!next) {
    return undefined;
  }
  if (typeof next === "string") {
    return next;
  }
  return next.href;
}

function regionHeaders(region: string | undefined): Record<string, string> | undefined {
  if (!region) {
    return undefined;
  }
  return {
    Region: region,
    "x-ads-region": region,
  };
}

function isAdminListUnavailable(error: unknown): boolean {
  return error instanceof ApsHttpError && (error.status === 403 || error.status === 404);
}

function mapAdminProject(project: Record<string, unknown>, hubId: string): ProjectSummary {
  const rawId = String(project.id ?? "");
  return {
    id: toDataManagementProjectId(rawId),
    name: String(project.name ?? rawId),
    status: optionalString(project.status),
    type: optionalString(project.type),
    classification: optionalString(project.classification),
    platform: optionalString(project.platform),
    jobNumber: optionalNullableString(project.jobNumber) ?? undefined,
    startDate: optionalNullableString(project.startDate) ?? undefined,
    endDate: optionalNullableString(project.endDate) ?? undefined,
    createdAt: optionalString(project.createdAt),
    updatedAt: optionalString(project.updatedAt),
    hubId,
  };
}

function mergeProjectLists(
  hubId: string,
  dataManagementProjects: ProjectSummary[],
  adminProjects: ProjectSummary[],
): ProjectSummary[] {
  const merged = new Map<string, ProjectSummary>();

  for (const project of dataManagementProjects) {
    merged.set(project.id, { ...project, hubId });
  }

  for (const project of adminProjects) {
    const existing = merged.get(project.id);
    merged.set(project.id, existing ? { ...existing, ...compactProject(project) } : project);
  }

  return [...merged.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function compactProject(project: ProjectSummary): Partial<ProjectSummary> {
  const compacted: Partial<ProjectSummary> = { id: project.id, hubId: project.hubId };
  if (project.name) {
    compacted.name = project.name;
  }
  if (project.status) {
    compacted.status = project.status;
  }
  if (project.type) {
    compacted.type = project.type;
  }
  if (project.classification) {
    compacted.classification = project.classification;
  }
  if (project.platform) {
    compacted.platform = project.platform;
  }
  if (project.jobNumber) {
    compacted.jobNumber = project.jobNumber;
  }
  if (project.startDate) {
    compacted.startDate = project.startDate;
  }
  if (project.endDate) {
    compacted.endDate = project.endDate;
  }
  if (project.createdAt) {
    compacted.createdAt = project.createdAt;
  }
  if (project.updatedAt) {
    compacted.updatedAt = project.updatedAt;
  }
  return compacted;
}

function applyProjectFilters(
  projects: ProjectSummary[],
  filters: ProjectListFilters,
): ProjectSummary[] {
  const statuses = splitFilter(filters.status);
  return projects.filter((project) => {
    if (!matchesName(project.name, filters.name)) {
      return false;
    }
    if (statuses.length > 0) {
      const status = (project.status ?? "").toLowerCase();
      if (!statuses.includes(status)) {
        return false;
      }
    }
    if (filters.classification) {
      const allowed = splitFilter(filters.classification);
      const classification = (project.classification ?? "").toLowerCase();
      if (classification && !allowed.includes(classification)) {
        return false;
      }
    }
    return true;
  });
}

function matchesName(value: string, filter: string | undefined): boolean {
  if (!filter) {
    return true;
  }
  return value.toLowerCase().includes(filter.trim().toLowerCase());
}

function splitFilter(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}
