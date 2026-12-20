import type { FormaApi } from "../core/aps/api.js";
import type { ToolkitConfig } from "../core/config.js";

export interface ToolContext {
  api: FormaApi;
  config: ToolkitConfig;
}

export interface AuthStatusResult {
  loggedIn: boolean;
  expiresAt?: string;
  scopes: string[];
  tokenPath: string;
  clientIdConfigured: boolean;
  writesEnabled: boolean;
}
