#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const ci = process.argv.includes("--ci");

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function configureCiIdentity() {
  git(["config", "user.name", "github-actions[bot]"]);
  git([
    "config",
    "user.email",
    "41898282+github-actions[bot]@users.noreply.github.com",
  ]);
}

function lastTag() {
  try {
    return git(["describe", "--tags", "--abbrev=0"]);
  } catch {
    return undefined;
  }
}

function commitsSince(tag) {
  const range = tag ? `${tag}..HEAD` : "HEAD";
  const output = git(["log", range, "--pretty=%s%n%b%n---"]);
  return output
    .split("\n---\n")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function nextVersion(current, messages) {
  const [major, minor, patch] = current.replace(/^v/, "").split(".").map(Number);
  const text = messages.join("\n");
  if (/BREAKING CHANGE/.test(text) || messages.some((message) => /^[a-z]+(\(.+\))?!:/.test(message))) {
    return `${major + 1}.0.0`;
  }
  if (messages.some((message) => /^feat(\(.+\))?:/.test(message))) {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

function releaseNotes(messages, version) {
  const lines = messages.map((message) => `- ${message.split("\n")[0]}`);
  return [`Release ${version}`, "", ...lines].join("\n");
}

if (ci) {
  configureCiIdentity();
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const previous = lastTag();
const messages = commitsSince(previous);

if (messages.length === 0) {
  console.log("No new commits since the last tag. Skipping release.");
  process.exit(0);
}

if (git(["tag", "--points-at", "HEAD"])) {
  console.log("HEAD is already tagged. Skipping release.");
  process.exit(0);
}

const version = previous ? nextVersion(previous, messages) : pkg.version || "0.1.0";
const notes = releaseNotes(messages, version);

if (!ci) {
  pkg.version = version;
  writeFileSync("package.json", `${JSON.stringify(pkg, null, 2)}\n`);
  git(["add", "package.json"]);
  git(["commit", "-m", `chore: release ${version}`]);
}

git(["tag", "-a", `v${version}`, "-m", `v${version}`]);

if (ci) {
  git(["push", "origin", `v${version}`]);
  execFileSync(
    "gh",
    ["release", "create", `v${version}`, "--title", `v${version}`, "--notes", notes],
    { stdio: "inherit", env: process.env },
  );
}

console.log(`Prepared release v${version}`);
