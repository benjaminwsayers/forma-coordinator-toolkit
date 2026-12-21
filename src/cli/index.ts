#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { Command } from "commander";
import { loginWithBrowser } from "../core/auth/login.js";
import { clearTokens } from "../core/auth/token-store.js";
import { loadConfig } from "../core/config.js";
import { loadDotEnv } from "../core/env.js";
import { ToolkitError } from "../core/errors.js";
import { parseOutputFormat, toCsv, toXlsx, type OutputFormat as AuditOutputFormat } from "../core/export.js";
import { redactSecrets } from "../core/redact.js";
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
  listReviewWorkflows,
  listReviews,
  resolveProject,
  resolveProjectId,
  runDoctor,
  usersAuditSheets,
  whoami,
  writePermissionAuditExports,
} from "../tools/index.js";
import type { ProjectUsersAudit } from "../tools/users.js";
import {
  emitFormattedOutput,
  formatCsv,
  formatJson,
  formatTable,
  printFolderTree,
  printJson,
  printPermissionAuditSummary,
  printTable,
  resolveOutputFormat,
  writeFormattedOutput,
  type OutputFormat,
  type TableCell,
} from "./format.js";

loadDotEnv();

const program = new Command();
program
  .name("forma")
  .description("Local read-only Forma / ACC coordinator toolkit")
  .version("0.1.0");

async function runLogin(options: { browser: boolean }): Promise<void> {
  const config = loadConfig();
  const result = await loginWithBrowser(config, {
    openBrowser: options.browser,
  });
  process.stdout.write(
    `Logged in. Token expires at ${new Date(result.tokens.expiresAt).toISOString()}\n`,
  );
}

program
  .command("login")
  .description("Sign in with 3-legged APS OAuth (PKCE + localhost callback)")
  .option("--no-browser", "Print the authorize URL without opening a browser")
  .action(runLogin);

const auth = program.command("auth").description("APS user login");

auth
  .command("login")
  .description("Sign in with 3-legged APS OAuth (PKCE + state)")
  .option("--no-browser", "Print the authorize URL without opening a browser")
  .action(runLogin);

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
    process.stdout.write(`Logged in: ${result.loggedIn ? "yes" : "no"}\n`);
    if (result.user?.name) {
      process.stdout.write(`User: ${result.user.name}\n`);
    }
    if (result.user?.email) {
      process.stdout.write(`Email: ${result.user.email}\n`);
    }
    if (result.user?.id) {
      process.stdout.write(`User ID: ${result.user.id}\n`);
    }
    if (result.tokenKindLabel) {
      process.stdout.write(`Token kind: ${result.tokenKindLabel}\n`);
    }
    if (result.tokenType) {
      process.stdout.write(`Token type: ${result.tokenType}\n`);
    }
    if (result.expiresAt) {
      process.stdout.write(`Expires at: ${result.expiresAt}\n`);
    }
    if (result.scopes.length > 0) {
      process.stdout.write(`Scopes: ${result.scopes.join(" ")}\n`);
    }
    if (result.profileError) {
      process.stdout.write(`Profile: ${result.profileError}\n`);
    }
  });

program
  .command("doctor")
  .description("Check APS app config, login, hub provisioning, region, token type, and admin rights")
  .option("--hub <hubId>", "Hub ID to inspect")
  .option("--project <projectId>", "Project ID to inspect")
  .option("--json", "Print JSON")
  .action(async (options: { hub?: string; project?: string; json?: boolean }) => {
    const config = loadConfig({ requireClientId: false });
    const session = config.clientId && getAuthStatus(config).loggedIn
      ? createSession()
      : undefined;
    const report = await runDoctor(config, session?.api, {
      hubId: options.hub,
      projectId: options.project,
    });
    if (options.json) {
      printJson(report);
    } else {
      for (const check of report.checks) {
        process.stdout.write(`[${check.status.toUpperCase()}] ${check.title}: ${check.message}\n`);
        if (check.remediation) {
          process.stdout.write(`  Fix: ${check.remediation}\n`);
        }
      }
      process.stdout.write(report.ok ? "Doctor: pass\n" : "Doctor: fail\n");
    }
    if (!report.ok) {
      process.exitCode = 1;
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
  .description("Read-only audit of project members, roles, companies, and access")
  .requiredOption("--project <project>", "Project name or ID, with or without the b. prefix")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, csv, or xlsx", "table")
  .option("--out <file>", "Write csv, json, or xlsx output to a local file")
  .option("--output <file>", "Write csv, json, or xlsx output to a local file")
  .action(async (options: {
    project: string;
    hub?: string;
    json?: boolean;
    format: string;
    out?: string;
    output?: string;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await exportProjectUsers(context, projectId, { hubId: options.hub });
    const format = parseOutputFormat(
      options.json && options.format === "table" ? "json" : options.format,
      options.json,
    );
    writeUsersAudit(result, format, options.out ?? options.output);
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
  .option("--out <dir>", "Write JSON, CSV, and XLSX matrix exports to a local directory")
  .action(async (options: {
    hub: string;
    project: string;
    maxDepth: string;
    json?: boolean;
    out?: string;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const audit = await auditPermissions(context, {
      hubId: options.hub,
      projectId,
      maxDepth: Number(options.maxDepth),
    });
    if (options.out) {
      const exported = writePermissionAuditExports(audit, options.out);
      process.stderr.write(
        `Wrote ${exported.jsonPath}, ${exported.csvPath}, and ${exported.xlsxPath}\n`,
      );
    }
    if (options.json) {
      printJson(audit);
      return;
    }
    printPermissionAuditSummary(audit);
  });

const reviews = program.command("reviews").description("Review commands");
reviews
  .command("list")
  .description("Read-only list of project reviews")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--status <status>", "Filter by review status, for example OPEN")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv", "table")
  .option("--output <path>", "Write output to a local file instead of stdout")
  .action(async (options: {
    project: string;
    hub?: string;
    status?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await listReviews(context, projectId, { status: options.status });
    writeListOutput({
      format: resolveOutputFormat(options),
      outputPath: options.output,
      jsonValue: result,
      rows: result.reviews.map((review) => ({
        name: review.name,
        status: review.status,
        workflow: review.workflowName ?? review.workflowId ?? "",
        currentStep: review.currentStepName ?? review.currentStepId ?? "",
        dueDate: review.currentStepDueDate ?? "",
        createdAt: review.createdAt ?? "",
        finishedAt: review.finishedAt ?? "",
        id: review.id,
      })),
      columns: [
        "name",
        "status",
        "workflow",
        "currentStep",
        "dueDate",
        "createdAt",
        "finishedAt",
        "id",
      ],
    });
  });

reviews
  .command("workflows")
  .description("Read-only list of project review workflows")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv", "table")
  .option("--output <path>", "Write output to a local file instead of stdout")
  .action(async (options: {
    project: string;
    hub?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await listReviewWorkflows(context, projectId);
    writeListOutput({
      format: resolveOutputFormat(options),
      outputPath: options.output,
      jsonValue: result,
      rows: result.workflows.map((workflow) => ({
        name: workflow.name,
        status: workflow.status,
        steps: workflow.stepCount,
        updatedAt: workflow.updatedAt ?? "",
        id: workflow.id,
      })),
      columns: ["name", "status", "steps", "updatedAt", "id"],
    });
  });

program
  .command("issues")
  .description("Issue commands")
  .command("list")
  .description("Read-only list of project issues")
  .requiredOption("--project <project>", "Project name or ID")
  .option("--hub <hubId>", "Hub ID used when resolving a project name")
  .option("--open", "Only include issues that are not closed")
  .option("--overdue", "Only include open issues with a due date before today")
  .option("--status <status>", "Filter by issue status, for example open")
  .option("--assignee <assigneeId>", "Filter by assignee Autodesk ID")
  .option("--json", "Print JSON")
  .option("--format <format>", "Output format: table, json, or csv", "table")
  .option("--output <path>", "Write output to a local file instead of stdout")
  .action(async (options: {
    project: string;
    hub?: string;
    open?: boolean;
    overdue?: boolean;
    status?: string;
    assignee?: string;
    json?: boolean;
    format?: string;
    output?: string;
  }) => {
    const session = createSession();
    const context = { api: session.api, config: session.config };
    const projectId = await resolveProjectId(context, options.project, options.hub);
    const result = await listIssues(context, projectId, {
      open: options.open,
      overdue: options.overdue,
      status: options.status,
      assignee: options.assignee,
    });
    writeListOutput({
      format: resolveOutputFormat(options),
      outputPath: options.output,
      jsonValue: result,
      rows: result.issues.map((issue) => ({
        id: issue.displayId ?? issue.id,
        title: issue.title,
        status: issue.status,
        type: issue.subtype ?? issue.type ?? "",
        assignee: issue.assignedTo ?? "",
        dueDate: issue.dueDate ?? "",
        overdue: issue.overdue ?? false,
      })),
      columns: ["id", "title", "status", "type", "assignee", "dueDate", "overdue"],
    });
  });

program
  .command("mcp")
  .description("Start the local MCP server over stdio")
  .action(async () => {
    await import("../mcp/index.js");
  });

function writeUsersAudit(
  audit: ProjectUsersAudit,
  format: AuditOutputFormat,
  outFile?: string,
): void {
  const sheets = usersAuditSheets(audit);
  const usersSheet = sheets[0];
  const companiesSheet = sheets[1];

  switch (format) {
    case "json": {
      const payload = `${JSON.stringify(audit, null, 2)}\n`;
      writeTextOutput(payload, outFile);
      return;
    }
    case "csv": {
      if (!usersSheet) {
        throw new ToolkitError("EXPORT_EMPTY", "Users sheet is missing.");
      }
      writeTextOutput(toCsv(usersSheet), outFile);
      return;
    }
    case "xlsx": {
      if (!outFile) {
        throw new ToolkitError("EXPORT_PATH", "XLSX export requires --out <file>.");
      }
      writeFileSync(outFile, toXlsx(sheets));
      process.stdout.write(`Wrote ${outFile}\n`);
      return;
    }
    case "table": {
      process.stdout.write(
        `Users: ${audit.total}  Active: ${audit.summary.active}  Pending: ${audit.summary.pending}  Disabled: ${audit.summary.disabled}  Flagged: ${audit.summary.flagged}\n`,
      );
      if (usersSheet) {
        printTable(usersSheet.rows, usersSheet.columns);
      }
      process.stdout.write(`Companies: ${audit.companies.length}\n`);
      if (companiesSheet) {
        printTable(companiesSheet.rows, companiesSheet.columns);
      }
      return;
    }
    default: {
      const exhaustive: never = format;
      throw new ToolkitError("EXPORT_FORMAT", `Unsupported format ${String(exhaustive)}`);
    }
  }
}

function writeTextOutput(payload: string, outFile?: string): void {
  if (outFile) {
    writeFileSync(outFile, payload, "utf8");
    process.stdout.write(`Wrote ${outFile}\n`);
    return;
  }
  process.stdout.write(payload);
}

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

function writeListOutput(input: {
  format: OutputFormat;
  outputPath?: string;
  jsonValue: unknown;
  rows: Array<Record<string, TableCell>>;
  columns: string[];
}): void {
  switch (input.format) {
    case "json":
      writeFormattedOutput(formatJson(input.jsonValue), input.outputPath);
      return;
    case "csv":
      writeFormattedOutput(formatCsv(input.rows, input.columns), input.outputPath);
      return;
    case "table":
      writeFormattedOutput(formatTable(input.rows, input.columns), input.outputPath);
      return;
    default: {
      const exhaustive: never = input.format;
      throw new Error(`Unsupported format: ${String(exhaustive)}`);
    }
  }
}


program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof ToolkitError || error instanceof Error
    ? error.message
    : String(error);
  console.error(redactSecrets(message));
  process.exitCode = 1;
});
