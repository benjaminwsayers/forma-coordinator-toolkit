import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export type StoredAuthKind = "2-legged" | "3-legged" | "ssa";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresAt: number;
  scope: string;
  obtainedAt: number;
  authKind?: StoredAuthKind;
}

export function tokenFilePath(formaHome: string): string {
  return join(formaHome, "tokens.json");
}

export function ssaTokenFilePath(formaHome: string): string {
  return join(formaHome, "ssa-tokens.json");
}

export function saveTokens(formaHome: string, tokens: StoredTokens): void {
  saveJsonFile(formaHome, "tokens.json", tokens);
}

export function saveJsonFile(
  formaHome: string,
  fileName: string,
  value: unknown,
): void {
  mkdirSync(formaHome, { recursive: true, mode: 0o700 });
  restrictPermissions(formaHome, 0o700);
  const filePath = join(formaHome, fileName);
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, {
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

export function loadSsaTokens(formaHome: string):
  | {
      accessToken: string;
      tokenType: string;
      expiresAt: number;
      scope: string;
      obtainedAt: number;
      authKind: "ssa";
    }
  | undefined {
  const filePath = ssaTokenFilePath(formaHome);
  if (!existsSync(filePath)) {
    return undefined;
  }
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as {
    accessToken?: string;
    tokenType?: string;
    expiresAt?: number;
    scope?: string;
    obtainedAt?: number;
    authKind?: string;
  };
  if (!parsed.accessToken || typeof parsed.expiresAt !== "number") {
    return undefined;
  }
  return {
    accessToken: parsed.accessToken,
    tokenType: parsed.tokenType ?? "Bearer",
    expiresAt: parsed.expiresAt,
    scope: parsed.scope ?? "",
    obtainedAt: parsed.obtainedAt ?? 0,
    authKind: "ssa",
  };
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
