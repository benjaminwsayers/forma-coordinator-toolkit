import { decodeJwtPayload } from "../core/auth/oauth.js";
import { loadTokens, tokenFilePath } from "../core/auth/token-store.js";
import type { AuthStatusResult, ToolContext } from "./types.js";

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

  result.expiresAt = new Date(tokens.expiresAt).toISOString();
  const payload = decodeJwtPayload(tokens.accessToken);
  const scopeClaim = payload.scope;
  if (Array.isArray(scopeClaim)) {
    result.scopes = scopeClaim.map((item) => String(item));
  } else if (typeof scopeClaim === "string") {
    result.scopes = scopeClaim.split(/\s+/).filter(Boolean);
  } else {
    result.scopes = tokens.scope.split(/\s+/).filter(Boolean);
  }
  return result;
}

export async function whoami(context: ToolContext): Promise<{
  status: AuthStatusResult;
  profile: Record<string, unknown> | undefined;
}> {
  const status = getAuthStatus(context.config);
  if (!status.loggedIn) {
    return { status, profile: undefined };
  }

  try {
    const profile = await context.api.whoami();
    return { status, profile };
  } catch {
    return { status, profile: undefined };
  }
}
