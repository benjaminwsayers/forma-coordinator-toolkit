import { inspectStoredTokens, tokenKindLabel } from "../core/auth/token-info.js";
import { loadTokens, tokenFilePath } from "../core/auth/token-store.js";
import type { AuthStatusResult, ToolContext, WhoamiResult } from "./types.js";

export function getAuthStatus(config: ToolContext["config"]): AuthStatusResult {
  const tokens = loadTokens(config.formaHome);
  const result: AuthStatusResult = {
    loggedIn: Boolean(tokens),
    scopes: [],
    tokenPath: tokenFilePath(config.formaHome),
    clientIdConfigured: config.clientId.length > 0,
    writesEnabled: config.allowWrites,
  };

  if (!tokens) {
    return result;
  }

  const inspection = inspectStoredTokens(tokens);
  result.expiresAt = inspection.expiresAt;
  result.scopes = inspection.scopes;
  result.tokenKind = inspection.kind;
  result.tokenType = inspection.tokenType;
  result.expired = inspection.expired;
  return result;
}

export async function whoami(context: ToolContext): Promise<WhoamiResult> {
  const status = getAuthStatus(context.config);
  const result: WhoamiResult = {
    loggedIn: status.loggedIn,
    tokenKind: status.tokenKind,
    tokenKindLabel: status.tokenKind ? tokenKindLabel(status.tokenKind) : undefined,
    tokenType: status.tokenType,
    scopes: status.scopes,
    expiresAt: status.expiresAt,
    expired: status.expired,
    profile: undefined,
  };

  if (!status.loggedIn) {
    return result;
  }

  try {
    const profile = await context.api.whoami();
    result.profile = sanitizeProfile(profile);
    result.user = {
      id: stringField(profile.sub) ?? stringField(profile.userId) ?? stringField(profile.user_id),
      name: stringField(profile.name) ?? stringField(profile.userName),
      email: stringField(profile.email) ?? stringField(profile.emailId),
    };
  } catch (error) {
    result.profileError = error instanceof Error ? error.message : "Unable to load the user profile.";
  }

  return result;
}

function sanitizeProfile(profile: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    "sub",
    "name",
    "given_name",
    "family_name",
    "preferred_username",
    "email",
    "email_verified",
    "userName",
    "userId",
    "emailId",
  ];
  const sanitized: Record<string, unknown> = {};
  for (const key of allowed) {
    if (profile[key] !== undefined) {
      sanitized[key] = profile[key];
    }
  }
  return sanitized;
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
