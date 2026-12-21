import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function readRepoFile(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

describe("GitHub Pages demo site", () => {
  it("ships a static docs site with the five P0 tools and fictional projects", () => {
    const required = [
      "docs/index.html",
      "docs/styles.css",
      "docs/js/app.js",
      "docs/js/data.js",
      "docs/js/format.js",
    ];
    for (const relativePath of required) {
      assert.equal(existsSync(join(repoRoot, relativePath)), true, relativePath);
    }

    const html = readRepoFile("docs/index.html");
    const data = readRepoFile("docs/js/data.js");
    const app = readRepoFile("docs/js/app.js");

    assert.match(html, /FORMA_ALLOW_WRITES=false/);
    assert.match(html, /Static demo data/);
    assert.match(app, /doctor \/ whoami/);
    assert.match(data, /Northgate Rail Hub/);
    assert.match(data, /Thames Civic Quarter/);
    assert.match(data, /ISO 19650 UK Template/);
    assert.match(app, /audit_project_users/);
    assert.match(app, /audit_folder_permissions/);
    assert.match(app, /list_issues/);
    assert.match(app, /forma permissions audit/);
    assert.match(app, /forma project users/);
  });

  it("deploys the docs folder with the GitHub Pages actions", () => {
    const workflow = readRepoFile(".github/workflows/pages.yml");
    assert.match(workflow, /actions\/upload-pages-artifact@v4/);
    assert.match(workflow, /actions\/deploy-pages@v4/);
    assert.match(workflow, /workflow_dispatch/);
    assert.match(workflow, /docs\/\*\*/);
    assert.match(workflow, /path: docs/);
  });

  it("documents the Pages URL and the one-time source toggle", () => {
    const readme = readRepoFile("README.md");
    assert.match(readme, /https:\/\/benjaminwsayers\.github\.io\/forma-coordinator-toolkit\//);
    assert.match(readme, /Settings → Pages/);
    assert.match(readme, /GitHub Actions/);
  });
});
