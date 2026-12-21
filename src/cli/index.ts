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
  listProjects,
  listReviews,
  whoami,
  writePermissionAuditExports,
} from "../tools/index.js";
import {
  printFolderTree,
  printJson,
  printPermissionAuditSummary,
  printTable,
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
  .option("--json", "Print JSON")
  .action(async (options: { json?: boolean }) => {
    const session = createSession();
    const hubs = await listHubs({ api: session.api, config: session.config });
    if (options.json) {
      printJson(hubs);
      return;
    }
    printTable(
      hubs.map((hub) => ({
        id: hub.id,
        name: hub.name,
        region: hub.region,
        type: hub.type,
      })),
      ["name", "id", "region", "type"],
    );
  });

program
  .command("projects")
  .description("Project commands")
  .command("list")
  .requiredOption("--hub <hubId>", "Hub ID, for example b.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx")
  .option("--json", "Print JSON")
  .action(async (options: { hub: string; json?: boolean }) => {
    const session = createSession();
    const projects = await listProjects(
      { api: session.api, config: session.config },
      options.hub,
    );
    if (options.json) {
      printJson(projects);
      return;
    }
    printTable(
      projects.map((project) => ({
        name: project.name,
        id: project.id,
        status: project.status,
      })),
      ["name", "id", "status"],
    );
  });

const project = program.command("project").description("Project inspection");
project
  .command("users")
  .description("Read-only export of project members, roles, companies, and product access")
  .requiredOption("--project <projectId>", "Project ID, with or without the b. prefix")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; json?: boolean }) => {
    const session = createSession();
    const result = await exportProjectUsers(
      { api: session.api, config: session.config },
      options.project,
    );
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
  .requiredOption("--project <projectId>", "Project ID")
  .option("--max-depth <n>", "Maximum folder depth", "12")
  .option("--json", "Print JSON")
  .action(async (options: {
    hub: string;
    project: string;
    maxDepth: string;
    json?: boolean;
  }) => {
    const session = createSession();
    const tree = await getFolderTree(
      { api: session.api, config: session.config },
      {
        hubId: options.hub,
        projectId: options.project,
        maxDepth: Number(options.maxDepth),
      },
    );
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
  .requiredOption("--project <projectId>", "Project ID")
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
    const audit = await auditPermissions(
      { api: session.api, config: session.config },
      {
        hubId: options.hub,
        projectId: options.project,
        maxDepth: Number(options.maxDepth),
      },
    );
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

program
  .command("reviews")
  .description("Review commands")
  .command("list")
  .requiredOption("--project <projectId>", "Project ID")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; json?: boolean }) => {
    const session = createSession();
    const result = await listReviews(
      { api: session.api, config: session.config },
      options.project,
    );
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
  .requiredOption("--project <projectId>", "Project ID")
  .option("--json", "Print JSON")
  .action(async (options: { project: string; json?: boolean }) => {
    const session = createSession();
    const result = await listIssues(
      { api: session.api, config: session.config },
      options.project,
    );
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

program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof ToolkitError || error instanceof Error
    ? error.message
    : String(error);
  console.error(message);
  process.exitCode = 1;
});
