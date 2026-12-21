# Postman API Reference

This directory holds a git-friendly export of the ACC / Forma API reference collection and a matching local environment. Both files contain placeholders only. They never include real client secrets, tokens, or project IDs.

| File | Purpose |
| --- | --- |
| [`acc-api-reference.postman_collection.json`](acc-api-reference.postman_collection.json) | Postman Collection v2.1 covering documented ACC / Forma requests |
| [`acc-local.postman_environment.json`](acc-local.postman_environment.json) | Environment **ACC – Local** with empty placeholder variables |

## Import into Postman Desktop or Web

1. Open Postman Desktop or [Postman Web](https://web.postman.co/).
2. Choose **Import**.
3. Import `acc-api-reference.postman_collection.json`.
4. Import `acc-local.postman_environment.json`.
5. Select the **ACC – Local** environment in the environment picker.

The collection uses OAuth 2.0 Authorization Code against Autodesk Platform Services. Path parameters and credentials are `{{variables}}` filled from the environment.

## Set credentials locally

In **ACC – Local**, fill these values on your machine only:

- `client_id` — APS app Client ID
- `client_secret` — APS app Client Secret (`type: secret`)
- `callback_url` — must exactly match a callback URL registered on the APS app

Leave every other variable empty until you need it for a specific request. Never export the environment after filling secrets, and never commit a filled copy.

`client_secret`, `access_token`, `refresh_token`, and `auth_code` are secret variables. After a successful token request, collection test scripts write `access_token` and `refresh_token` into the active environment.

## Live-data safety

Most requests are named with an HTTP method prefix (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`). AEC Data Model GraphQL operations are `POST` even when the name is the GraphQL field.

Always read the method before sending a request. `POST`, `PUT`, `PATCH`, and `DELETE` can create, update, or delete live Forma / ACC data. Use a non-production hub and project, and do not run write requests against live projects unless you intend to change that data.

This toolkit remains read-only by default. The collection is a reference for documented APS endpoints, including write operations that the CLI and MCP server do not perform.
