import type { FormaApi } from "../core/aps/api.js";
import type { TokenKind } from "../core/auth/token-info.js";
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
  tokenKind?: TokenKind;
  tokenType?: string;
  expired?: boolean;
}

export interface WhoamiResult {
  loggedIn: boolean;
  tokenKind?: TokenKind;
  tokenKindLabel?: string;
  tokenType?: string;
  scopes: string[];
  expiresAt?: string;
  expired?: boolean;
  user?: {
    id?: string;
    name?: string;
    email?: string;
  };
  profile: Record<string, unknown> | undefined;
  profileError?: string;
}

export type DoctorCheckStatus = "pass" | "fail" | "warn" | "skip";

export interface DoctorCheck {
  id: string;
  title: string;
  status: DoctorCheckStatus;
  message: string;
  remediation?: string;
}

export interface DoctorReport {
  ok: boolean;
  checks: DoctorCheck[];
}
