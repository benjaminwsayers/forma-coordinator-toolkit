import { APS_USERINFO_URL } from "../config.js";
import type { ApsHttpClient, QueryValue } from "../http.js";
import {
  encodePathSegment,
  toAccProjectId,
  toDataManagementProjectId,
} from "../ids.js";
import type {
  FolderNode,
  FolderPermissionRow,
  HubInspection,
  HubSummary,
  HubWarning,
  IssueSummary,
  IssueTypeSummary,
  JsonApiResource,
  ProjectSummary,
  ProjectUserSummary,
  ReviewSummary,
  ReviewWorkflowSummary,
  StatusCounts,
} from "./types.js";

export class FormaApi {
  constructor(private readonly http: ApsHttpClient) {}

  async whoami(): Promise<Record<string, unknown>> {
    return this.http.get<Record<string, unknown>>(APS_USERINFO_URL);
  }

  async listHubs(): Promise<HubSummary[]> {
    const inspection = await this.inspectHubs();
    return inspection.hubs;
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

  async listProjectUsers(projectId: string): Promise<ProjectUserSummary[]> {
    const accProjectId = toAccProjectId(projectId);
    const users = await this.http.getOffsetPages<Record<string, unknown>>(
      `/construction/admin/v1/projects/${encodePathSegment(accProjectId)}/users`,
      { limit: 200 },
      200,
    );

    return users.map((user) => ({
      id: String(user.id ?? ""),
      name: String(user.name ?? ""),
      email: String(user.email ?? ""),
      status: optionalString(user.status),
      companyId: optionalNullableString(user.companyId),
      companyName: optionalNullableString(user.companyName),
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
