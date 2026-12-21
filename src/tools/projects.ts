import type {
  ProjectListFilters,
  ProjectSummary,
} from "../core/aps/types.js";
import { ToolkitError } from "../core/errors.js";
import {
  looksLikeProjectId,
  toAccProjectId,
  toDataManagementHubId,
  toDataManagementProjectId,
} from "../core/ids.js";
import type { ToolContext } from "./types.js";

export interface ResolveProjectInput {
  project: string;
  hubId?: string;
}

export async function listProjects(
  context: ToolContext,
  hubId: string,
  filters: ProjectListFilters = {},
): Promise<ProjectSummary[]> {
  return context.api.listProjects(hubId, filters);
}

export async function listProjectTemplates(
  context: ToolContext,
  hubId: string,
  filters: ProjectListFilters = {},
): Promise<ProjectSummary[]> {
  return context.api.listProjectTemplates(hubId, filters);
}

export async function resolveProject(
  context: ToolContext,
  input: ResolveProjectInput,
): Promise<ProjectSummary> {
  const needle = input.project.trim();
  if (!needle) {
    throw new ToolkitError("PROJECT_NOT_FOUND", "Project name or ID is required.");
  }

  const candidates = await loadResolveCandidates(context, input.hubId);
  const idMatches = candidates.filter((project) => idsMatch(project.id, needle));
  if (idMatches.length === 1 && idMatches[0]) {
    return idMatches[0];
  }
  if (idMatches.length > 1) {
    throw ambiguousProjectError(needle, idMatches);
  }

  if (looksLikeProjectId(needle)) {
    throw new ToolkitError(
      "PROJECT_NOT_FOUND",
      `No project found with ID "${needle}".`,
    );
  }

  const exactNameMatches = candidates.filter(
    (project) => project.name.toLowerCase() === needle.toLowerCase(),
  );
  if (exactNameMatches.length === 1 && exactNameMatches[0]) {
    return exactNameMatches[0];
  }
  if (exactNameMatches.length > 1) {
    throw ambiguousProjectError(needle, exactNameMatches);
  }

  const partialMatches = candidates.filter((project) =>
    project.name.toLowerCase().includes(needle.toLowerCase()),
  );
  if (partialMatches.length === 1 && partialMatches[0]) {
    return partialMatches[0];
  }
  if (partialMatches.length > 1) {
    throw ambiguousProjectError(needle, partialMatches);
  }

  throw new ToolkitError(
    "PROJECT_NOT_FOUND",
    `No project found matching "${needle}".`,
  );
}

export async function resolveProjectId(
  context: ToolContext,
  project: string,
  hubId?: string,
): Promise<string> {
  if (looksLikeProjectId(project) && !hubId) {
    return toDataManagementProjectId(project.trim());
  }
  const resolved = await resolveProject(context, { project, hubId });
  return resolved.id;
}

async function loadResolveCandidates(
  context: ToolContext,
  hubId: string | undefined,
): Promise<ProjectSummary[]> {
  if (hubId) {
    return context.api.listProjectsForResolve(toDataManagementHubId(hubId));
  }

  const hubs = await context.api.listHubs();
  const projects: ProjectSummary[] = [];
  for (const hub of hubs) {
    projects.push(...await context.api.listProjectsForResolve(hub.id));
  }
  return projects;
}

function idsMatch(projectId: string, value: string): boolean {
  return toAccProjectId(projectId).toLowerCase() === toAccProjectId(value).toLowerCase();
}

function ambiguousProjectError(
  needle: string,
  matches: ProjectSummary[],
): ToolkitError {
  const listed = matches
    .map((project) => `${project.name} (${project.id})`)
    .join(", ");
  return new ToolkitError(
    "PROJECT_AMBIGUOUS",
    `Project "${needle}" is ambiguous. Matches: ${listed}. Pass a project ID or a more specific name.`,
  );
}
