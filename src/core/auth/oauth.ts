import { APS_TOKEN_URL, type ToolkitConfig } from "../config.js";
import { AuthError } from "../errors.js";
import {
  loadTokens,
  saveTokens,
  tokensAreFresh,
  type StoredTokens,
} from "./token-store.js";

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

export async function exchangeAuthorizationCode(
  config: ToolkitConfig,
  input: { code: string; codeVerifier: string },
  fetchImpl: typeof fetch = fetch,
): Promise<StoredTokens> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: config.callbackUrl,
    code_verifier: input.codeVerifier,
  });

  const tokens = await postToken(config, body, fetchImpl);
  if (!tokens.refresh_token) {
    throw new AuthError("APS token response did not include a refresh token.");
  }
  return toStoredTokens(tokens, config.scopes);
}

export async function refreshAccessToken(
  config: ToolkitConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredTokens> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: config.scopes,
  });
  const tokens = await postToken(config, body, fetchImpl);
  return toStoredTokens(
    {
      ...tokens,
      refresh_token: tokens.refresh_token ?? refreshToken,
    },
    config.scopes,
  );
}

export async function getValidAccessToken(
  config: ToolkitConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const stored = loadTokens(config.formaHome);
  if (!stored) {
    throw new AuthError("Not logged in. Run `forma auth login` first.");
  }
  if (tokensAreFresh(stored)) {
    return stored.accessToken;
  }

  const refreshed = await refreshAccessToken(
    config,
    stored.refreshToken,
    fetchImpl,
  );
  saveTokens(config.formaHome, refreshed);
  return refreshed.accessToken;
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  const payload = parts[1];
  if (!payload) {
    return {};
  }
  const padded = payload.replace(/-/g, "+").replace(/_/g, "/");
  const json = Buffer.from(padded, "base64").toString("utf8");
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function postToken(
  config: ToolkitConfig,
  body: URLSearchParams,
  fetchImpl: typeof fetch,
): Promise<TokenResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };

  if (config.clientSecret) {
    const basic = Buffer.from(
      `${config.clientId}:${config.clientSecret}`,
    ).toString("base64");
    headers.Authorization = `Basic ${basic}`;
  } else {
    body.set("client_id", config.clientId);
  }

  const response = await fetchImpl(APS_TOKEN_URL, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  if (!response.ok) {
    throw new AuthError(
      `APS token request failed (${response.status}). Check APS_CLIENT_ID, APS_CLIENT_SECRET, and APS_CALLBACK_URL.`,
    );
  }

  const payload = (await response.json()) as TokenResponse;
  if (!payload.access_token) {
    throw new AuthError("APS token response did not include an access token.");
  }
  return payload;
}

function toStoredTokens(response: TokenResponse, fallbackScope: string): StoredTokens {
  if (!response.refresh_token) {
    throw new AuthError("APS token response did not include a refresh token.");
  }
  return {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
    tokenType: response.token_type,
    expiresAt: Date.now() + response.expires_in * 1000,
    scope: response.scope ?? fallbackScope,
    obtainedAt: Date.now(),
    authKind: "3-legged",
  };
}
