import { homedir } from "node:os";
import { join } from "node:path";
import { AuthError } from "./errors.js";
import { envFlagEnabled } from "./env.js";

export const DEFAULT_CALLBACK_URL = "http://localhost:8787/callback";
export const DEFAULT_SCOPES = "data:read account:read user-profile:read";
export const APS_AUTHORIZE_URL =
  "https://developer.api.autodesk.com/authentication/v2/authorize";
export const APS_TOKEN_URL =
  "https://developer.api.autodesk.com/authentication/v2/token";
export const APS_API_BASE = "https://developer.api.autodesk.com";
export const APS_USERINFO_URL = "https://developer.api.autodesk.com/userinfo";

export interface ToolkitConfig {
  clientId: string;
  clientSecret: string | undefined;
  callbackUrl: string;
  scopes: string;
  region: string | undefined;
  formaHome: string;
  allowWrites: boolean;
  requestTimeoutMs: number;
}

export function defaultFormaHome(): string {
  const override = process.env.FORMA_HOME?.trim();
  if (override) {
    return override;
  }
  return join(homedir(), ".forma-toolkit");
}

export function loadConfig(options?: { requireClientId?: boolean }): ToolkitConfig {
  const requireClientId = options?.requireClientId ?? true;
  const clientId = process.env.APS_CLIENT_ID?.trim() ?? "";
  if (requireClientId && clientId.length === 0) {
    throw new AuthError(
      "APS_CLIENT_ID is missing. Copy .env.example to .env and add your APS app credentials.",
    );
  }

  const clientSecretRaw = process.env.APS_CLIENT_SECRET?.trim();
  const regionRaw = process.env.APS_REGION?.trim();

  return {
    clientId,
    clientSecret: clientSecretRaw ? clientSecretRaw : undefined,
    callbackUrl: process.env.APS_CALLBACK_URL?.trim() || DEFAULT_CALLBACK_URL,
    scopes: process.env.APS_SCOPES?.trim() || DEFAULT_SCOPES,
    region: regionRaw ? regionRaw : undefined,
    formaHome: defaultFormaHome(),
    allowWrites: envFlagEnabled("FORMA_ALLOW_WRITES", false),
    requestTimeoutMs: 30_000,
  };
}
