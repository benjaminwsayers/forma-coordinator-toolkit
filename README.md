# Forma / ACC Coordinator Toolkit

Local CLI and MCP server for Autodesk Forma / ACC coordinator work. It wraps documented APS APIs for hub admin, Docs folders, permissions, reviews, and issues.

This first release is **read-only**. It does not create, update, or delete Forma data.

## Safety guarantees

Live project data safety comes first.

- CLI and MCP commands only perform read requests by default.
- The APS HTTP client refuses `POST`, `PATCH`, `PUT`, and `DELETE` unless writes are explicitly unlocked.
- MCP write tools stay disabled unless `FORMA_ALLOW_WRITES=true`. The default is `false`, and this release still registers read-only tools only.
- Future write helpers must produce a dry-run plan, require `--apply`, ask for interactive confirmation, and save a local JSON snapshot before any mutation.
- Tokens live outside the repository in `~/.forma-toolkit/` with restrictive POSIX permissions.
- `.env`, token caches, and snapshot directories are gitignored.
- Tests and fixtures use invented example IDs only.

## Requirements

- Node.js 20 or later
- npm
- An APS app with a callback URL of `http://localhost:8787/callback`
- The APS Client ID added as a custom integration on the Forma / ACC hub

The CLI and MCP server do not require Docker, cloud hosting, or a web UI. A static demo site is published separately on GitHub Pages.

## Quick start

```bash
git clone https://github.com/benjaminwsayers/forma-coordinator-toolkit.git
cd forma-coordinator-toolkit
npm install
npm run build
cp .env.example .env
```

Edit `.env` with your APS app credentials, then:

```bash
npx forma login
npx forma whoami
npx forma doctor
npx forma hubs list
```

## APS app setup

1. Create an app at [https://aps.autodesk.com/myapps](https://aps.autodesk.com/myapps).
2. Add the callback URL `http://localhost:8787/callback`.
3. Copy the Client ID and Client Secret into local `.env`.
4. Ask a hub admin to add the Client ID under Hub Admin → Custom Integrations.
5. Sign in with `forma login`. The CLI opens a browser, listens on localhost, and stores tokens in `~/.forma-toolkit/tokens.json`.
6. Run `forma doctor` to check app config, hub custom integration, region header, token type, and admin rights.

Default scopes are read-only:

```text
data:read account:read user-profile:read
```

## CLI examples

```bash
forma login
forma auth login
forma auth status
forma whoami
forma doctor
forma hubs list
forma hubs list --json
forma hubs list --name Example --format csv --output hubs.csv
forma projects list --hub b.hub-example-0001
forma projects list --hub b.hub-example-0001 --status active --name Harbour --format csv
forma projects templates --hub b.hub-example-0001 --json
forma projects resolve --hub b.hub-example-0001 --project "Harbour Offices"
forma project users --project b.project-example-0001
forma project users --hub b.hub-example-0001 --project "Harbour Offices"
forma project users --project b.project-example-0001 --format csv
forma project users --project b.project-example-0001 --format xlsx --out project-users.xlsx
forma folders tree --hub b.hub-example-0001 --project b.project-example-0001
forma permissions audit --hub b.hub-example-0001 --project b.project-example-0001
forma permissions audit --hub b.hub-example-0001 --project b.project-example-0001 --out ./permission-audit
forma reviews list --project b.project-example-0001
forma reviews workflows --project b.project-example-0001
forma issues list --project b.project-example-0001 --open --overdue
forma issues list --project b.project-example-0001 --format csv --output issues.csv
forma auth logout
```

Project IDs may be supplied with or without the Data Management `b.` prefix. Admin, permissions, and issues calls strip the prefix automatically. Project-scoped commands also accept a project name; if the name matches more than one project, the command stops with an ambiguity error.

`forma projects list` merges Data Management (`project/v1`) and ACC Admin (`construction/admin/v1`) results so listings include status, type, and dates. Use `forma projects templates` to list `classification=template` projects. Output formats are `table`, `json`, and `csv`, either on stdout or written to a local file with `--output`.

`forma project users` is a read-only audit. It lists members with company, roles, and project admin flag, marks pending users as `PENDING` and disabled or deleted users as `INACTIVE`, and can write `table`, `json`, `csv`, or `xlsx`. Admin GET traffic is throttled below the 600 requests/minute Hub Admin read limit.

## MCP server

Build first, then point Cursor or Claude Desktop at the local stdio server.

Cursor (`.cursor/mcp.json`) or Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "forma": {
      "command": "node",
      "args": ["/absolute/path/to/forma-coordinator-toolkit/dist/mcp/index.js"],
      "env": {
        "FORMA_ALLOW_WRITES": "false"
      }
    }
  }
}
```

The MCP process reads `.env` from the current working directory and uses the same local token cache as the CLI. Run `forma auth login` before starting the server.

`forma permissions audit` walks the Docs folder tree, resolves USER, COMPANY, and ROLE subjects, distinguishes inherited vs explicit grants, and can write a folder × subject matrix to local JSON, CSV, and XLSX files.

Read-only MCP tools:

- `whoami`
- `doctor`
- `auth_status`
- `list_hubs`
- `list_projects`
- `list_project_templates`
- `resolve_project`
- `list_project_users`
- `audit_project_users`
- `list_folder_tree`
- `audit_folder_permissions`
- `list_reviews`
- `list_review_workflows`
- `list_issues`

## Interactive demo

A static GitHub Pages demo of the five P0 tools is published at:

https://benjaminwsayers.github.io/forma-coordinator-toolkit/

The site uses fictional example project data only: Northgate Rail Hub, Thames Civic Quarter, and an ISO 19650 UK template. Live Autodesk OAuth still runs locally through the Node CLI and MCP server. The demo stays read-only and documents `FORMA_ALLOW_WRITES=false`.

To publish the site the first time:

1. Open this repository on GitHub.
2. Go to **Settings → Pages**.
3. Set **Source** to **GitHub Actions**.

The [`pages` workflow](.github/workflows/pages.yml) deploys [`docs/`](docs/) on pushes to `main` that change the site or the workflow, and it can also be run manually with `workflow_dispatch`.

## Postman API Reference

A Postman Collection v2.1 export of documented ACC / Forma endpoints lives in [`postman/`](postman/README.md):

- [`postman/acc-api-reference.postman_collection.json`](postman/acc-api-reference.postman_collection.json)
- [`postman/acc-local.postman_environment.json`](postman/acc-local.postman_environment.json)

Import both files, then fill `client_id` and `client_secret` locally in **ACC – Local**. See [`postman/README.md`](postman/README.md) for import steps and the live-data safety reminder.

## Development

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the branch and commit workflow.

## Scope

This toolkit covers Autodesk ACC / Forma wrappers, connectors, and coordinator automation. It does not include naming-standard checks or information-requirement tooling.

SSA credentials are optional. Configure `APS_SSA_ID`, `APS_SSA_KEY_ID`, and `APS_SSA_PRIVATE_KEY_PATH` only when preparing scheduled batch jobs. Interactive coordinator work uses 3-legged login.

## License

MIT
