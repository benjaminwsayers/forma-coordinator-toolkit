import { createPrivateKey, createSign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { APS_TOKEN_URL, type ToolkitConfig } from "../config.js";
import { AuthError } from "../errors.js";
import { loadSsaTokens, saveJsonFile } from "./token-store.js";

export { loadSsaTokens };

export const SSA_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:jwt-bearer";
export const SSA_ASSERTION_TTL_SECONDS = 300;

export interface SsaCredentials {
  clientId: string;
  clientSecret: string;
  accountId: string;
  keyId: string;
  privateKeyPem: string;
  scopes: string[];
}

export interface SsaTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

export interface StoredSsaTokens {
  accessToken: string;
  tokenType: string;
  expiresAt: number;
  scope: string;
  obtainedAt: number;
  authKind: "ssa";
}

export interface SsaConfigStatus {
  configured: boolean;
  missing: string[];
}

export function inspectSsaConfig(config: ToolkitConfig): SsaConfigStatus {
  const missing: string[] = [];
  if (!config.clientId) {
    missing.push("APS_CLIENT_ID");
  }
  if (!config.clientSecret) {
    missing.push("APS_CLIENT_SECRET");
  }
  if (!config.ssa.accountId) {
    missing.push("APS_SSA_ID");
  }
  if (!config.ssa.keyId) {
    missing.push("APS_SSA_KEY_ID");
  }
  if (!config.ssa.privateKeyPath) {
    missing.push("APS_SSA_PRIVATE_KEY_PATH");
  } else if (!existsSync(config.ssa.privateKeyPath)) {
    missing.push("APS_SSA_PRIVATE_KEY_PATH (file not found)");
  }

  return {
    configured: missing.length === 0,
    missing,
  };
}

export function loadSsaCredentials(config: ToolkitConfig): SsaCredentials {
  const status = inspectSsaConfig(config);
  if (!status.configured || !config.clientSecret || !config.ssa.accountId || !config.ssa.keyId || !config.ssa.privateKeyPath) {
    throw new AuthError(
      `SSA is not fully configured. Missing: ${status.missing.join(", ") || "SSA credentials"}.`,
    );
  }

  return {
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    accountId: config.ssa.accountId,
    keyId: config.ssa.keyId,
    privateKeyPem: readFileSync(config.ssa.privateKeyPath, "utf8"),
    scopes: config.scopes.split(/\s+/).filter(Boolean),
  };
}

export function createSsaAssertion(
  credentials: SsaCredentials,
  now = Date.now(),
): string {
  const header = {
    alg: "RS256",
    kid: credentials.keyId,
  };
  const payload = {
    iss: credentials.clientId,
    sub: credentials.accountId,
    aud: APS_TOKEN_URL,
    exp: Math.floor(now / 1000) + SSA_ASSERTION_TTL_SECONDS,
    scope: credentials.scopes,
  };

  const encodedHeader = base64Url(Buffer.from(JSON.stringify(header), "utf8"));
  const encodedPayload = base64Url(Buffer.from(JSON.stringify(payload), "utf8"));
  const signer = createSign("RSA-SHA256");
  signer.update(`${encodedHeader}.${encodedPayload}`);
  signer.end();
  const signature = signer.sign(createPrivateKey(credentials.privateKeyPem));
  return `${encodedHeader}.${encodedPayload}.${base64Url(signature)}`;
}

export async function exchangeSsaAssertion(
  credentials: SsaCredentials,
  assertion: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 30_000,
): Promise<StoredSsaTokens> {
  const body = new URLSearchParams({
    grant_type: SSA_GRANT_TYPE,
    assertion,
    scope: credentials.scopes.join(" "),
  });
  const basic = Buffer.from(
    `${credentials.clientId}:${credentials.clientSecret}`,
  ).toString("base64");

  const response = await fetchImpl(APS_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new AuthError(
      `SSA token request failed (${response.status}). Check the service account ID, key ID, private key, and client secret.`,
    );
  }

  const payload = (await response.json()) as SsaTokenResponse;
  if (!payload.access_token) {
    throw new AuthError("SSA token response did not include an access token.");
  }

  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type || "Bearer",
    expiresAt: Date.now() + payload.expires_in * 1000,
    scope: payload.scope ?? credentials.scopes.join(" "),
    obtainedAt: Date.now(),
    authKind: "ssa",
  };
}

export async function requestSsaAccessToken(
  config: ToolkitConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredSsaTokens> {
  const credentials = loadSsaCredentials(config);
  const assertion = createSsaAssertion(credentials);
  const tokens = await exchangeSsaAssertion(
    credentials,
    assertion,
    fetchImpl,
    config.requestTimeoutMs,
  );
  saveSsaTokens(config.formaHome, tokens);
  return tokens;
}

export function saveSsaTokens(formaHome: string, tokens: StoredSsaTokens): void {
  saveJsonFile(formaHome, "ssa-tokens.json", tokens);
}

function base64Url(buffer: Buffer): string {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}
