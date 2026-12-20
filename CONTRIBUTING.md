# Contributing

## Workflow

This repository uses `main` plus short-lived feature branches.

1. Branch from the latest `main`.
2. Keep changes focused and local-only. Do not add cloud hosting, Docker requirements, or a web UI unless that is an agreed later step.
3. Open a pull request into `main`.
4. CI runs lint, typecheck, and unit tests on the pull request.
5. After merge, the release workflow tags `main` and publishes a GitHub Release.

## Safety rules

- Keep the toolkit read-only by default.
- Do not commit `.env`, tokens, snapshots, or real project data.
- Use invented fixture IDs such as `b.hub-example-0001` and `alex.coordinator@example.com`.
- Any future write helper must:
  1. Produce a dry-run plan first
  2. Require an explicit `--apply` flag
  3. Ask for interactive confirmation
  4. Save a local JSON snapshot before the API mutation
- MCP write tools must stay behind `FORMA_ALLOW_WRITES=true`, defaulting to `false`.

## Conventional Commits

Use Conventional Commits so the release workflow can choose the next semantic version:

- `feat:` → minor
- `fix:` → patch
- `feat!:` or a `BREAKING CHANGE:` footer → major
- `docs:`, `chore:`, `test:`, `ci:` → patch when a release is cut from `main`

Examples:

```text
feat: add read-only project user export
fix: honour Retry-After on APS 429 responses
docs: clarify APS callback URL setup
```

## Local checks

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
```

## Local release fallback

If the GitHub Actions release workflow cannot run, create the next tag locally after merging to `main`:

```bash
npm run release
git push origin main --follow-tags
```

`npm run release` reads Conventional Commits since the last tag, updates `package.json`, and creates a local git tag. It does not publish to npm. The GitHub Actions release workflow configures a bot git identity before tagging on `main`.
