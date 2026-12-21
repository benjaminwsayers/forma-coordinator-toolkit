#!/usr/bin/env node
import { Command } from "commander";
import { loginWithBrowser } from "../core/auth/login.js";
import { clearTokens } from "../core/auth/token-store.js";
import { loadConfig } from "../core/config.js";
import { loadDotEnv } from "../core/env.js";
import { ToolkitError } from "../core/errors.js";
import { createSession } from "../core/session.js";
import {
  auditPermissions,
  exportProjectUsers,
  getAuthStatus,
  getFolderTree,
  listHubs,
  listIssues,
  listProjectTemplates,
  listProjects,
  listReviews,
  resolveProject,
  resolveProjectId,
  whoami,
} from "../tools/index.js";
import {
  emitFormattedOutput,
  printFolderTree,
  printJson,
  printTable,
  resolveOutputFormat,
} from "./format.js";

loadDotEnv();

const program = new Command();
program
  .name("forma")
  .description("Local read-only Forma / ACC coordinator toolkit")
  .version("0.1.0");

const auth = program.command("auth").description("APS user login");

auth
  .command("login")
  .description("Sign in with 3-legged APS OAuth (PKCE + state)")
  .option("--no-browser", "Print the authorize URL without opening a browser")
  .action(async (options: { browser: boolean }) => {
    const config = loadConfig();
    const result = await loginWithBrowser(config, {
      openBrowser: options.browser,
    });
    process.stdout.write(
      `Logged in. Token expires at ${new Date(result.tokens.expiresAt).toISOString()}\n`,
    );
  });

auth
  .command("status")
  .description("Show local APS login status and scopes")
  .option("--json", "Print JSON")
  .action((options: { json?: boolean }) => {
    const config = loadConfig({ requireClientId: false });
    const status = getAuthStatus(config);
    if (options.json) {
      printJson(status);
      return;
    }
    process.stdout.write(`Logged in: ${status.loggedIn ? "yes" : "no"}\n`);
    process.stdout.write(`Client ID configured: ${status.clientIdConfigured ? "yes" : "no"}\n`);
    process.stdout.write(`Writes enabled: ${status.writesEnabled ? "yes" : "no"}\n`);
    process.stdout.write(`Token file: ${status.tokenPath}\n`);
    if (status.expiresAt) {
      process.stdout.write(`Expires at: ${status.expiresAt}\n`);
    }
    if (status.scopes.length > 0) {
      process.stdout.write(`Scopes: ${status.scopes.join(" ")}\n`);
    }
  });

auth
  .command("logout")
  .description("Delete the local token cache")
  .action(() => {
    const config = loadConfig({ requireClientId: false });
    clearTokens(config.formaHome);
    process.stdout.write("Logged out. Local tokens removed.\n");
  });

program
  .command("whoami")
  .description("Verify APS login and show the current user")
  .option("--json", "Print JSON")
  .action(async (options: { json?: boolean }) => {
    const session = createSession();
    const result = await whoami({ api: session.api, config: session.config });
    if (options.json) {
      printJson(result);
      return;
    }
    process.stdout.write(`Logged in: ${result.status.loggedIn ? "yes" : "no"}\n`);
    if (result.profile) {
      const name = String(result.profile.name ?? result.profile.userName ?? "");
      const email = String(result.profile.email ?? result.profile.emailId ?? "");
      process.stdout.write(`User: ${name}\n`);
      process.stdout.write(`Email: ${email}\n`);
    }
    if (result.status.scopes.length > 0) {
      process.stdout.write(`Scopes: ${result.status.scopes.join(" ")}\n`);
    }
  });

program
  .command("hubs")
  .description("Hub commands")
  .command("list")
  .description("List accessible hubs")
  .option("--name <name>", "Filter hubs by name")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv")
  .option("--output <path>", "Write output to a local file")
  .action(async (options: {
    name?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const hubs = await listHubs(
      { api: session.api, config: session.config },
      { name: options.name },
    );
    const rows = hubs.map((hub) => ({
      id: hub.id,
      name: hub.name,
      region: hub.region,
      type: hub.type,
    }));
    emitFormattedOutput({
      format: resolveOutputFormat(options),
      jsonValue: hubs,
      rows,
      columns: ["name", "id", "region", "type"],
      outputPath: options.output,
    });
  });

const projectsCommand = program.command("projects").description("Project commands");
projectsCommand
  .command("list")
  .requiredOption("--hub <hubId>", "Hub ID, for example b.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx")
  .option("--status <status>", "Filter by status, comma-separated")
  .option("--name <name>", "Filter projects by name")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv")
  .option("--output <path>", "Write output to a local file")
  .action(async (options: {
    hub: string;
    status?: string;
    name?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const projects = await listProjects(
      { api: session.api, config: session.config },
      options.hub,
      { status: options.status, name: options.name },
    );
    emitFormattedOutput({
      format: resolveOutputFormat(options),
      jsonValue: projects,
      rows: projects.map(projectRow),
      columns: PROJECT_COLUMNS,
      outputPath: options.output,
    });
  });

projectsCommand
  .command("templates")
  .description("List project templates for later template-based creation")
  .requiredOption("--hub <hubId>", "Hub ID, for example b.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx")
  .option("--status <status>", "Filter by status, comma-separated")
  .option("--name <name>", "Filter templates by name")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv")
  .option("--output <path>", "Write output to a local file")
  .action(async (options: {
    hub: string;
    status?: string;
    name?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const templates = await listProjectTemplates(
      { api: session.api, config: session.config },
      options.hub,
      { status: options.status, name: options.name },
    );
    emitFormattedOutput({
      format: resolveOutputFormat(options),
      jsonValue: templates,
      rows: templates.map(projectRow),
      columns: PROJECT_COLUMNS,
      outputPath: options.output,
    });
  });

projectsCommand
  .command("resolve")
  .description("Resolve a project name or ID to a project ID")
  .requiredOption("--project <nameOrId>", "Project name or ID, with or without the b. prefix")
  .option("--hub <hubId>", "Hub ID used to narrow the search")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv")
  .option("--output <path>", "Write output to a local file")
  .action(async (options: {
    project: string;
    hub?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const project = await resolveProject(
      { api: session.api, config: session.config },
      { project: options.project, hubId: options.hub },
    );
    emitFormattedOutput({
      format: resolveOutputFormat(options),
      jsonValue: project,
      rows: [projectRow(project)],
      columns: PROJECT_COLUMNS,
      outputPath: options.output,
    });
  });

const project = program.command("project").description("Project inspection");
project
  .command("users")
  .description("Read-only export of project members, roles, companies, and product access")
  .requiredOption("--project <project>", "Project name or ID, with or without the b. prefix")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; hub?: string; json?: boolean }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await exportProjectUsers(context, projectId);
    if (options.json) {
      printJson(result);
      return;
    }
    process.stdout.write(`Users: ${result.total}\n`);
    printTable(
      result.users.map((user) => ({
        name: user.name,
        email: user.email,
        company: user.companyName ?? "",
        roles: user.roles.map((role) => role.name).join(", "),
        status: user.status,
        products: user.products
          .filter((product) => product.access !== "none")
          .map((product) => `${product.key}:${product.access}`)
          .join(", "),
      })),
      ["name", "email", "company", "roles", "status", "products"],
    );
  });

program
  .command("folders")
  .description("Docs folder commands")
  .command("tree")
  .requiredOption("--hub <hubId>", "Hub ID")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--max-depth <n>", "Maximum folder depth", "12")
  .option("--json", "Print JSON")
  .action(async (options: {
    hub: string;
    project: string;
    maxDepth: string;
    json?: boolean;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const tree = await getFolderTree(context, {
      hubId: options.hub,
      projectId,
      maxDepth: Number(options.maxDepth),
    });
    if (options.json) {
      printJson(tree);
      return;
    }
    printFolderTree(tree);
  });

program
  .command("permissions")
  .description("Docs permission commands")
  .command("audit")
  .requiredOption("--hub <hubId>", "Hub ID")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--max-depth <n>", "Maximum folder depth", "12")
  .option("--json", "Print JSON")
  .action(async (options: {
    hub: string;
    project: string;
    maxDepth: string;
    json?: boolean;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const audit = await auditPermissions(context, {
      hubId: options.hub,
      projectId,
      maxDepth: Number(options.maxDepth),
    });
    if (options.json) {
      printJson(audit);
      return;
    }
    process.stdout.write(
      `Folders with permissions: ${audit.folderCount}; rows: ${audit.permissionCount}\n`,
    );
    printTable(
      audit.rows.map((row) => ({
        folder: row.folderPath,
        subject: row.name,
        type: row.subjectType,
        actions: row.actions.join(","),
        inherited: row.inheritActions.join(","),
      })),
      ["folder", "subject", "type", "actions", "inherited"],
    );
  });

program
  .command("reviews")
  .description("Review commands")
  .command("list")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; hub?: string; json?: boolean }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await listReviews(context, projectId);
    if (options.json) {
      printJson(result);
      return;
    }
    process.stdout.write(`Reviews: ${result.summary.total}\n`);
    printJson(result.summary.byStatus);
    printTable(
      result.reviews.map((review) => ({
        name: review.name,
        status: review.status,
        id: review.id,
      })),
      ["name", "status", "id"],
    );
  });

program
  .command("issues")
  .description("Issue commands")
  .command("list")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; hub?: string; json?: boolean }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await listIssues(context, projectId);
    if (options.json) {
      printJson(result);
      return;
    }
    process.stdout.write(`Issues: ${result.summary.total}\n`);
    printJson(result.summary.byStatus);
    printTable(
      result.issues.map((issue) => ({
        id: issue.displayId ?? issue.id,
        title: issue.title,
        status: issue.status,
      })),
      ["id", "title", "status"],
    );
  });

program
  .command("mcp")
  .description("Start the local MCP server over stdio")
  .action(async () => {
    await import("../mcp/index.js");
  });

const PROJECT_COLUMNS = [
  "name",
  "id",
  "status",
  "type",
  "classification",
  "startDate",
  "endDate",
  "createdAt",
  "updatedAt",
];

function projectRow(project: {
  name: string;
  id: string;
  status?: string;
  type?: string;
  classification?: string;
  startDate?: string;
  endDate?: string;
  createdAt?: string;
  updatedAt?: string;
}): Record<string, string | undefined> {
  return {
    name: project.name,
    id: project.id,
    status: project.status,
    type: project.type,
    classification: project.classification,
    startDate: project.startDate,
    endDate: project.endDate,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof ToolkitError || error instanceof Error
    ? error.message
    : String(error);
  console.error(message);
  process.exitCode = 1;
});
