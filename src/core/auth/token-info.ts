import { decodeJwtPayload } from "./oauth.js";
import type { StoredAuthKind, StoredTokens } from "./token-store.js";

export type TokenKind = StoredAuthKind | "unknown";

export interface TokenInspection {
  kind: TokenKind;
  tokenType: string;
  scopes: string[];
  expiresAt: string;
  expired: boolean;
  userId?: string;
  clientId?: string;
}

export function inspectStoredTokens(
  tokens: StoredTokens,
  now = Date.now(),
): TokenInspection {
  const payload = decodeJwtPayload(tokens.accessToken);
  const userId = stringClaim(payload.userid) ?? stringClaim(payload.user_id);
  const clientId = stringClaim(payload.client_id) ?? stringClaim(payload.aud);
  const scopes = readScopes(payload.scope, tokens.scope);
  const expClaim = numberClaim(payload.exp);
  const expiresAtMs = expClaim ? expClaim * 1000 : tokens.expiresAt;

  return {
    kind: classifyTokenKind(tokens, userId, clientId),
    tokenType: tokens.tokenType || "Bearer",
    scopes,
    expiresAt: new Date(expiresAtMs).toISOString(),
    expired: expiresAtMs <= now,
    userId,
    clientId: stringClaim(payload.client_id),
  };
}

export function classifyTokenKind(
  tokens: Pick<StoredTokens, "authKind" | "refreshToken">,
  userId: string | undefined,
  clientId: string | undefined,
): TokenKind {
  if (tokens.authKind) {
    return tokens.authKind;
  }
  if (userId) {
    return "3-legged";
  }
  if (clientId && !tokens.refreshToken) {
    return "2-legged";
  }
  if (tokens.refreshToken) {
    return "3-legged";
  }
  return "unknown";
}

export function tokenKindLabel(kind: TokenKind): string {
  switch (kind) {
    case "2-legged":
      return "2-legged (client credentials)";
    case "3-legged":
      return "3-legged (user login)";
    case "ssa":
      return "SSA (secure service account)";
    case "unknown":
      return "unknown";
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function readScopes(claim: unknown, fallback: string): string[] {
  if (Array.isArray(claim)) {
    return claim.map((item) => String(item)).filter(Boolean);
  }
  if (typeof claim === "string" && claim.trim().length > 0) {
    return claim.split(/\s+/).filter(Boolean);
  }
  return fallback.split(/\s+/).filter(Boolean);
}

function stringClaim(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberClaim(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
