#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { loadConfig } from "../core/config.js";
import { loadDotEnv } from "../core/env.js";
import { redactSecrets } from "../core/redact.js";
import { createSession } from "../core/session.js";
import {
  auditPermissions,
  exportProjectUsers,
  getAuthStatus,
  getFolderTree,
  listHubs,
  listIssues,
  listProjects,
  listReviewWorkflows,
  listReviews,
  runDoctor,
  whoami,
} from "../tools/index.js";

loadDotEnv();

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text" as const, text: redactSecrets(message) }],
    isError: true,
  };
}

function createServer(): McpServer {
  const server = new McpServer({
    name: "forma-coordinator-toolkit",
    version: "0.1.0",
  });

  const writesEnabled = process.env.FORMA_ALLOW_WRITES === "true";
  if (writesEnabled) {
    console.error(
      "FORMA_ALLOW_WRITES=true, but this release still registers read-only tools only.",
    );
  } else {
    console.error("Forma MCP server running in read-only mode.");
  }

  server.registerTool(
    "whoami",
    {
      description:
        "Verify APS login and return the current user, token kind, scopes, and expiry. Never returns raw tokens.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(await whoami({ api: session.api, config: session.config }));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "doctor",
    {
      description:
        "Read-only APS provisioning doctor: app config, custom integration, region, token type, and admin rights.",
      inputSchema: z.object({
        hubId: z.string().optional().describe("Optional hub ID to inspect"),
        projectId: z.string().optional().describe("Optional project ID to inspect"),
      }),
    },
    async ({ hubId, projectId }) => {
      try {
        const config = loadConfig({ requireClientId: false });
        const session = config.clientId && getAuthStatus(config).loggedIn
          ? createSession({ allowWrites: false })
          : undefined;
        return textResult(
          await runDoctor(config, session?.api, { hubId, projectId }),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "auth_status",
    {
      description: "Show local APS login status, expiry, and scopes.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const session = createSession({
          allowWrites: false,
          requireClientId: false,
        });
        return textResult(getAuthStatus(session.config));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_hubs",
    {
      description: "List accessible Forma / ACC hubs.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(await listHubs({ api: session.api, config: session.config }));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_projects",
    {
      description: "List projects in a hub.",
      inputSchema: z.object({
        hubId: z.string().describe("Hub ID, usually prefixed with b."),
      }),
    },
    async ({ hubId }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await listProjects({ api: session.api, config: session.config }, hubId),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_project_users",
    {
      description:
        "Read-only export of project members, roles, companies, and product access.",
      inputSchema: z.object({
        projectId: z.string().describe("Project ID, with or without the b. prefix"),
      }),
    },
    async ({ projectId }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await exportProjectUsers(
            { api: session.api, config: session.config },
            projectId,
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_folder_tree",
    {
      description: "Read-only Docs folder hierarchy for a project.",
      inputSchema: z.object({
        hubId: z.string(),
        projectId: z.string(),
        maxDepth: z.number().int().positive().optional(),
      }),
    },
    async ({ hubId, projectId, maxDepth }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await getFolderTree(
            { api: session.api, config: session.config },
            { hubId, projectId, maxDepth },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "audit_folder_permissions",
    {
      description: "Read-only Docs folder permission audit for a project.",
      inputSchema: z.object({
        hubId: z.string(),
        projectId: z.string(),
        maxDepth: z.number().int().positive().optional(),
      }),
    },
    async ({ hubId, projectId, maxDepth }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await auditPermissions(
            { api: session.api, config: session.config },
            { hubId, projectId, maxDepth },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_reviews",
    {
      description:
        "Read-only list of project reviews with status, workflow, current step, and dates.",
      inputSchema: z.object({
        projectId: z.string(),
        status: z.string().optional().describe("Optional review status filter, for example OPEN"),
      }),
    },
    async ({ projectId, status }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await listReviews(
            { api: session.api, config: session.config },
            projectId,
            { status },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_review_workflows",
    {
      description: "Read-only list of project review workflows and their steps.",
      inputSchema: z.object({
        projectId: z.string(),
      }),
    },
    async ({ projectId }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await listReviewWorkflows(
            { api: session.api, config: session.config },
            projectId,
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list_issues",
    {
      description:
        "Read-only list of project issues with status, type, assignee, and due date. Supports open, overdue, status, and assignee filters.",
      inputSchema: z.object({
        projectId: z.string(),
        open: z.boolean().optional().describe("Only include issues that are not closed"),
        overdue: z
          .boolean()
          .optional()
          .describe("Only include open issues with a due date before today"),
        status: z.string().optional().describe("Optional issue status filter"),
        assignee: z.string().optional().describe("Optional assignee Autodesk ID filter"),
      }),
    },
    async ({ projectId, open, overdue, status, assignee }) => {
      try {
        const session = createSession({ allowWrites: false });
        return textResult(
          await listIssues(
            { api: session.api, config: session.config },
            projectId,
            { open, overdue, status, assignee },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}

void serveStdio(createServer);
