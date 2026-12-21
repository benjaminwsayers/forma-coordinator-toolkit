import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const collectionPath = join(repoRoot, "postman", "acc-api-reference.postman_collection.json");
const environmentPath = join(repoRoot, "postman", "acc-local.postman_environment.json");

const COLLECTION_SCHEMA = "https://schema.getpostman.com/json/collection/v2.1.0/collection.json";
const SECRET_ENV_KEYS = ["client_secret", "access_token", "refresh_token", "auth_code"] as const;

interface PostmanItem {
  name?: unknown;
  item?: unknown;
  request?: unknown;
  description?: unknown;
}

interface PostmanCollection {
  info?: {
    name?: unknown;
    schema?: unknown;
    _postman_id?: unknown;
  };
  item?: unknown;
}

interface PostmanEnvironmentValue {
  key?: unknown;
  value?: unknown;
  type?: unknown;
  enabled?: unknown;
}

interface PostmanEnvironment {
  name?: unknown;
  values?: unknown;
  _postman_variable_scope?: unknown;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function walkItems(items: unknown, path: string, visit: (item: PostmanItem, itemPath: string) => void): void {
  assert.ok(Array.isArray(items), `${path} must be an array of collection items`);
  for (const [index, raw] of items.entries()) {
    assert.equal(typeof raw, "object", `${path}[${index}] must be an object`);
    assert.notEqual(raw, null, `${path}[${index}] must be an object`);
    const item = raw as PostmanItem;
    const name = typeof item.name === "string" ? item.name : "";
    const itemPath = name ? `${path}/${name}` : `${path}[${index}]`;
    visit(item, itemPath);
    if (Array.isArray(item.item)) {
      walkItems(item.item, itemPath, visit);
    }
  }
}

describe("Postman API reference exports", () => {
  it("parses the collection and environment JSON files", () => {
    const collection = readJson(collectionPath) as PostmanCollection;
    const environment = readJson(environmentPath) as PostmanEnvironment;
    assert.equal(typeof collection, "object");
    assert.equal(typeof environment, "object");
  });

  it("has valid Postman collection schema metadata", () => {
    const collection = readJson(collectionPath) as PostmanCollection;
    assert.equal(typeof collection.info?.name, "string");
    assert.ok(String(collection.info?.name).length > 0);
    assert.equal(collection.info?.schema, COLLECTION_SCHEMA);
    assert.equal(typeof collection.info?._postman_id, "string");
    assert.ok(Array.isArray(collection.item));
    assert.ok((collection.item as unknown[]).length > 0);
  });

  it("has valid Postman environment schema metadata", () => {
    const environment = readJson(environmentPath) as PostmanEnvironment;
    assert.equal(environment.name, "ACC – Local");
    assert.equal(environment._postman_variable_scope, "environment");
    assert.ok(Array.isArray(environment.values));
    assert.equal((environment.values as unknown[]).length, 94);
  });

  it("keeps every environment variable as an empty placeholder", () => {
    const environment = readJson(environmentPath) as PostmanEnvironment;
    const values = environment.values as PostmanEnvironmentValue[];
    const keys = new Set<string>();

    for (const entry of values) {
      assert.equal(typeof entry.key, "string");
      const key = String(entry.key);
      assert.ok(key.length > 0);
      assert.equal(keys.has(key), false, `duplicate environment key ${key}`);
      keys.add(key);
      assert.equal(entry.value, "", `${key} must be an empty placeholder`);
      assert.equal(typeof entry.type, "string");
    }

    for (const secretKey of SECRET_ENV_KEYS) {
      const entry = values.find((value) => value.key === secretKey);
      assert.ok(entry, `missing secret variable ${secretKey}`);
      assert.equal(entry.type, "secret");
      assert.equal(entry.value, "");
    }
  });

  it("has no empty collection items", () => {
    const collection = readJson(collectionPath) as PostmanCollection;
    let requestCount = 0;

    walkItems(collection.item, "collection", (item, itemPath) => {
      assert.equal(typeof item.name, "string", `${itemPath} is missing a name`);
      assert.ok(String(item.name).trim().length > 0, `${itemPath} has an empty name`);

      const hasChildren = Array.isArray(item.item);
      const hasRequest = item.request !== undefined;
      assert.equal(
        hasChildren || hasRequest,
        true,
        `${itemPath} is neither a folder nor a request`,
      );
      assert.equal(
        hasChildren && hasRequest,
        false,
        `${itemPath} cannot be both a folder and a request`,
      );

      if (hasChildren) {
        const children = item.item as unknown[];
        const description = typeof item.description === "string" ? item.description.trim() : "";
        assert.ok(
          children.length > 0 || description.length > 0,
          `${itemPath} is an empty folder without notes`,
        );
        return;
      }

      requestCount += 1;
      assert.equal(typeof item.request, "object", `${itemPath} is missing a request object`);
      assert.notEqual(item.request, null, `${itemPath} is missing a request object`);
      const request = item.request as { method?: unknown; url?: unknown };
      assert.equal(typeof request.method, "string", `${itemPath} is missing an HTTP method`);
      assert.ok(String(request.method).length > 0, `${itemPath} has an empty HTTP method`);
      assert.notEqual(request.url, undefined, `${itemPath} is missing a URL`);
    });

    assert.ok(requestCount > 0, "collection must contain requests");
  });
});
