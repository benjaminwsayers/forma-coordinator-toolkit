import { loadConfig, type ToolkitConfig } from "./config.js";
import { loadDotEnv } from "./env.js";
import { ApsHttpClient } from "./http.js";
import { FormaApi } from "./aps/api.js";
import { getValidAccessToken } from "./auth/oauth.js";
import { createSafetyGuard, type SafetyGuard } from "./safety.js";

export interface Session {
  config: ToolkitConfig;
  safety: SafetyGuard;
  http: ApsHttpClient;
  api: FormaApi;
}

export function createSession(options?: {
  allowWrites?: boolean;
  fetchImpl?: typeof fetch;
  requireClientId?: boolean;
}): Session {
  loadDotEnv();
  const config = loadConfig({ requireClientId: options?.requireClientId ?? true });
  const safety = createSafetyGuard(options?.allowWrites ?? config.allowWrites);
  const http = new ApsHttpClient({
    getAccessToken: () => getValidAccessToken(config, options?.fetchImpl ?? fetch),
    safety,
    fetchImpl: options?.fetchImpl,
    timeoutMs: config.requestTimeoutMs,
    region: config.region,
  });
  return {
    config,
    safety,
    http,
    api: new FormaApi(http),
  };
}
