import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresAt: number;
  scope: string;
  obtainedAt: number;
}

export function tokenFilePath(formaHome: string): string {
  return join(formaHome, "tokens.json");
}

export function saveTokens(formaHome: string, tokens: StoredTokens): void {
  mkdirSync(formaHome, { recursive: true, mode: 0o700 });
  restrictPermissions(formaHome, 0o700);
  const filePath = tokenFilePath(formaHome);
  writeFileSync(filePath, `${JSON.stringify(tokens, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  restrictPermissions(filePath, 0o600);
}

export function loadTokens(formaHome: string): StoredTokens | undefined {
  const filePath = tokenFilePath(formaHome);
  if (!existsSync(filePath)) {
    return undefined;
  }
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as StoredTokens;
  if (!parsed.accessToken || !parsed.refreshToken) {
    return undefined;
  }
  return parsed;
}

export function clearTokens(formaHome: string): void {
  const filePath = tokenFilePath(formaHome);
  if (existsSync(filePath)) {
    unlinkSync(filePath);
  }
}

export function tokensAreFresh(tokens: StoredTokens, skewMs = 60_000): boolean {
  return tokens.expiresAt - skewMs > Date.now();
}

function restrictPermissions(target: string, mode: number): void {
  try {
    chmodSync(target, mode);
  } catch {
    // Windows and some locked-down filesystems ignore POSIX modes.
  }
}
