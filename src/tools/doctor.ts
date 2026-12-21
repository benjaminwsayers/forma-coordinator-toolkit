import { inspectSsaConfig, loadSsaTokens } from "../core/auth/ssa.js";
import { inspectStoredTokens, tokenKindLabel } from "../core/auth/token-info.js";
import { loadTokens } from "../core/auth/token-store.js";
import type { ToolkitConfig } from "../core/config.js";
import { ApsHttpError } from "../core/errors.js";
import type { FormaApi } from "../core/aps/api.js";
import type { HubSummary } from "../core/aps/types.js";
import { whoami } from "./auth.js";
import type { DoctorCheck, DoctorReport, ToolContext } from "./types.js";

const LOCALHOST_CALLBACK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/callback$/;
const READ_SCOPES = ["data:read", "account:read"];

export interface DoctorOptions {
  hubId?: string;
  projectId?: string;
}

export async function runDoctor(
  config: ToolkitConfig,
  api: FormaApi | undefined,
  options: DoctorOptions = {},
): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];
  checks.push(checkAppConfig(config));
  checks.push(checkSsaConfig(config));

  const tokens = loadTokens(config.formaHome);
  const ssaTokens = loadSsaTokens(config.formaHome);
  checks.push(checkLogin(config, Boolean(tokens)));
  checks.push(checkTokenType(tokens, ssaTokens));
  checks.push(checkTokenFreshness(tokens));

  if (!api || !tokens) {
    checks.push(skipCheck("user_identity", "Signed-in user identity", "Skipped until a 3-legged login is available."));
    checks.push(skipCheck("custom_integration", "Hub custom integration", "Skipped until a 3-legged login is available."));
    checks.push(skipCheck("region_header", "Region header", "Skipped until hubs can be listed."));
    checks.push(skipCheck("admin_rights", "Admin rights", "Skipped until hubs and projects can be listed."));
    return toReport(checks);
  }

  const context: ToolContext = { api, config };
  const identity = await whoami(context);
  checks.push(checkUserIdentity(identity.user, identity.profileError));

  let hubs: HubSummary[] = [];
  try {
    const inspection = await api.inspectHubs();
    hubs = inspection.hubs;
    checks.push(checkCustomIntegration(inspection.hubs, inspection.warnings, config.clientId));
    checks.push(checkRegionHeader(config.region, inspection.hubs, options.hubId));
  } catch (error) {
    checks.push(failFromHttp(
      "custom_integration",
      "Hub custom integration",
      error,
      "Ask a hub admin to add this APS Client ID under Hub Admin → Custom Integrations, then retry.",
    ));
    checks.push(skipCheck("region_header", "Region header", "Skipped because hubs could not be listed."));
  }

  checks.push(await checkAdminRights(api, hubs, identity.user?.email, options));
  return toReport(checks);
}

function checkAppConfig(config: ToolkitConfig): DoctorCheck {
  if (!config.clientId) {
    return fail(
      "aps_app_config",
      "APS app config",
      "APS_CLIENT_ID is missing.",
      "Copy .env.example to .env and set APS_CLIENT_ID from your APS app.",
    );
  }
  if (!LOCALHOST_CALLBACK.test(config.callbackUrl)) {
    return fail(
      "aps_app_config",
      "APS app config",
      `Callback URL ${config.callbackUrl} is not a localhost /callback URL.`,
      "Register http://localhost:8787/callback on the APS app and set APS_CALLBACK_URL to the same value.",
    );
  }

  const missingScopes = READ_SCOPES.filter((scope) => !config.scopes.split(/\s+/).includes(scope));
  if (missingScopes.length > 0) {
    return fail(
      "aps_app_config",
      "APS app config",
      `Configured scopes are missing ${missingScopes.join(", ")}.`,
      "Set APS_SCOPES to include data:read account:read user-profile:read.",
    );
  }

  if (!config.clientSecret) {
    return warn(
      "aps_app_config",
      "APS app config",
      "APS_CLIENT_ID and localhost callback are set. APS_CLIENT_SECRET is empty.",
      "Add APS_CLIENT_SECRET if this is a Traditional Web App. Public PKCE clients can leave it blank.",
    );
  }

  return pass(
    "aps_app_config",
    "APS app config",
    "Client ID, localhost callback, read-only scopes, and client secret are configured.",
  );
}

function checkSsaConfig(config: ToolkitConfig): DoctorCheck {
  const status = inspectSsaConfig(config);
  const anySet = Boolean(
    config.ssa.accountId || config.ssa.keyId || config.ssa.privateKeyPath,
  );

  if (!anySet) {
    return pass(
      "ssa_config",
      "SSA scaffolding",
      "SSA is optional for interactive login and is not configured.",
    );
  }
  if (!status.configured) {
    return fail(
      "ssa_config",
      "SSA scaffolding",
      `SSA is only partly configured. Missing: ${status.missing.join(", ")}.`,
      "Set APS_SSA_ID, APS_SSA_KEY_ID, APS_SSA_PRIVATE_KEY_PATH, APS_CLIENT_ID, and APS_CLIENT_SECRET. Keep the private key outside the repository.",
    );
  }
  return pass(
    "ssa_config",
    "SSA scaffolding",
    "SSA credentials are present for later scheduled batch jobs.",
  );
}

function checkLogin(config: ToolkitConfig, loggedIn: boolean): DoctorCheck {
  if (loggedIn) {
    return pass("login", "Local login", "A local 3-legged token cache is present.");
  }
  return fail(
    "login",
    "Local login",
    "No local APS tokens were found.",
    "Run `forma login` to complete 3-legged OAuth with PKCE.",
  );
}

function checkTokenType(
  tokens: ReturnType<typeof loadTokens>,
  ssaTokens: ReturnType<typeof loadSsaTokens>,
): DoctorCheck {
  if (!tokens && !ssaTokens) {
    return skipCheck("token_type", "Token type", "Skipped because no access token is stored.");
  }

  if (tokens) {
    const inspection = inspectStoredTokens(tokens);
    switch (inspection.kind) {
      case "3-legged":
        return pass(
          "token_type",
          "Token type",
          `Current token is ${tokenKindLabel(inspection.kind)}.`,
        );
      case "ssa":
        return pass(
          "token_type",
          "Token type",
          `Current token is ${tokenKindLabel(inspection.kind)}.`,
        );
      case "2-legged":
        return fail(
          "token_type",
          "Token type",
          "Current token is 2-legged and has no user context.",
          "Run `forma login` for a 3-legged user token, or configure SSA for scheduled jobs.",
        );
      case "unknown":
        return warn(
          "token_type",
          "Token type",
          "Could not classify the stored access token as 2-legged, 3-legged, or SSA.",
          "Log out, then run `forma login` again.",
        );
      default: {
        const exhaustive: never = inspection.kind;
        return exhaustive;
      }
    }
  }

  return pass(
    "token_type",
    "Token type",
    "An SSA token cache is present for scheduled jobs.",
  );
}

function checkTokenFreshness(tokens: ReturnType<typeof loadTokens>): DoctorCheck {
  if (!tokens) {
    return skipCheck("token_expiry", "Token expiry", "Skipped because the user is not logged in.");
  }
  const inspection = inspectStoredTokens(tokens);
  if (!inspection.expired) {
    return pass(
      "token_expiry",
      "Token expiry",
      `Access token expires at ${inspection.expiresAt}. Refresh happens automatically.`,
    );
  }
  if (tokens.refreshToken) {
    return warn(
      "token_expiry",
      "Token expiry",
      `Access token expired at ${inspection.expiresAt}, but a refresh token is stored.`,
      "The next API call will refresh the token. If refresh fails, run `forma login` again.",
    );
  }
  return fail(
    "token_expiry",
    "Token expiry",
    `Access token expired at ${inspection.expiresAt}.`,
    "Run `forma login` to get a new 3-legged token.",
  );
}

function checkUserIdentity(
  user: { id?: string; name?: string; email?: string } | undefined,
  profileError: string | undefined,
): DoctorCheck {
  if (user?.email || user?.name || user?.id) {
    const label = user.email ?? user.name ?? user.id;
    return pass("user_identity", "Signed-in user identity", `Signed in as ${label}.`);
  }
  return fail(
    "user_identity",
    "Signed-in user identity",
    profileError ?? "The userinfo endpoint did not return a profile.",
    "Confirm the token is 3-legged or SSA and includes user-profile:read, then run `forma whoami`.",
  );
}

function checkCustomIntegration(
  hubs: HubSummary[],
  warnings: Array<{ httpStatus?: string; title?: string; detail?: string }>,
  clientId: string,
): DoctorCheck {
  const permissionWarnings = warnings.filter((warning) =>
    warning.httpStatus === "403" ||
    /custom integration|permission to access this API|white-?listed/i.test(
      `${warning.title ?? ""} ${warning.detail ?? ""}`,
    ),
  );

  if (hubs.length > 0) {
    const warningNote = permissionWarnings.length > 0
      ? ` Some regions still reported ${permissionWarnings.length} provisioning warning(s).`
      : "";
    return pass(
      "custom_integration",
      "Hub custom integration",
      `The app can list ${hubs.length} hub(s).${warningNote}`,
    );
  }

  if (permissionWarnings.length > 0) {
    return fail(
      "custom_integration",
      "Hub custom integration",
      "Hub listing returned no hubs and APS reported a provisioning permission error.",
      `Ask a hub admin to add Client ID ${clientId || "(missing)"} under Hub Admin → Custom Integrations for each hub region.`,
    );
  }

  return fail(
    "custom_integration",
    "Hub custom integration",
    "No hubs were returned for this login.",
    `Ask a hub admin to add Client ID ${clientId || "(missing)"} under Hub Admin → Custom Integrations, and confirm the signed-in user is a hub member.`,
  );
}

function checkRegionHeader(
  configuredRegion: string | undefined,
  hubs: HubSummary[],
  hubId: string | undefined,
): DoctorCheck {
  const selected = hubId
    ? hubs.find((hub) => hub.id === hubId || hub.id === `b.${hubId}` || `b.${hub.id}` === hubId)
    : hubs[0];
  const hubRegion = selected?.region;

  if (!hubRegion) {
    if (configuredRegion) {
      return pass(
        "region_header",
        "Region header",
        `APS_REGION is set to ${configuredRegion}. Hub region was not returned.`,
      );
    }
    return warn(
      "region_header",
      "Region header",
      "APS_REGION is not set and hub region is unknown.",
      "Set APS_REGION to the hub region, for example US or EMEA, so Admin API calls send the Region header.",
    );
  }

  if (!configuredRegion) {
    return fail(
      "region_header",
      "Region header",
      `Hub region is ${hubRegion}, but APS_REGION is not set.`,
      `Set APS_REGION=${hubRegion} in .env so requests include the Region header.`,
    );
  }

  if (configuredRegion.toUpperCase() !== hubRegion.toUpperCase()) {
    return fail(
      "region_header",
      "Region header",
      `APS_REGION=${configuredRegion} does not match hub region ${hubRegion}.`,
      `Set APS_REGION=${hubRegion} for this hub.`,
    );
  }

  return pass(
    "region_header",
    "Region header",
    `APS_REGION=${configuredRegion} matches the hub region.`,
  );
}

async function checkAdminRights(
  api: FormaApi,
  hubs: HubSummary[],
  email: string | undefined,
  options: DoctorOptions,
): Promise<DoctorCheck> {
  const hub = options.hubId
    ? hubs.find((item) => item.id === options.hubId || item.id === `b.${options.hubId}`)
    : hubs[0];
  if (!hub) {
    return skipCheck(
      "admin_rights",
      "Admin rights",
      "Skipped because no hub is available to inspect.",
    );
  }

  try {
    const projects = await api.listProjects(hub.id);
    const requestedProjectId = options.projectId;
    const project = requestedProjectId
      ? projects.find((item) =>
        item.id === requestedProjectId ||
        item.id === `b.${requestedProjectId}` ||
        item.id.replace(/^b\./, "") === requestedProjectId.replace(/^b\./, "")
      )
      : projects[0];
    if (!project) {
      return fail(
        "admin_rights",
        "Admin rights",
        "No projects were visible in the selected hub.",
        "Confirm the signed-in user is a project member, then retry with --project.",
      );
    }

    const users = await api.listProjectUsers(project.id);
    const current = email
      ? users.find((user) => user.email.toLowerCase() === email.toLowerCase())
      : undefined;
    if (current?.accessLevels?.accountAdmin || current?.accessLevels?.projectAdmin) {
      const role = current.accessLevels.accountAdmin ? "account admin" : "project admin";
      return pass(
        "admin_rights",
        "Admin rights",
        `Signed-in user is a ${role} on ${project.name}.`,
      );
    }
    if (current) {
      return fail(
        "admin_rights",
        "Admin rights",
        `Signed-in user is a project member on ${project.name} without admin rights.`,
        "Ask a hub admin to grant account admin or project admin if coordinator admin APIs are required.",
      );
    }
    if (users.length > 0) {
      return warn(
        "admin_rights",
        "Admin rights",
        `Project users are readable on ${project.name}, but the signed-in user was not matched by email.`,
        "Confirm the Autodesk profile email matches the Forma project user email.",
      );
    }
    return fail(
      "admin_rights",
      "Admin rights",
      `No project users were returned for ${project.name}.`,
      "Admin user listing usually requires project admin or account admin rights.",
    );
  } catch (error) {
    return failFromHttp(
      "admin_rights",
      "Admin rights",
      error,
      "Admin endpoints need account:read plus account admin or project admin rights. Ask a hub admin to grant access.",
    );
  }
}

function toReport(checks: DoctorCheck[]): DoctorReport {
  return {
    ok: checks.every((check) => check.status !== "fail"),
    checks,
  };
}

function pass(id: string, title: string, message: string): DoctorCheck {
  return { id, title, status: "pass", message };
}

function warn(
  id: string,
  title: string,
  message: string,
  remediation: string,
): DoctorCheck {
  return { id, title, status: "warn", message, remediation };
}

function fail(
  id: string,
  title: string,
  message: string,
  remediation: string,
): DoctorCheck {
  return { id, title, status: "fail", message, remediation };
}

function skipCheck(id: string, title: string, message: string): DoctorCheck {
  return { id, title, status: "skip", message };
}

function failFromHttp(
  id: string,
  title: string,
  error: unknown,
  remediation: string,
): DoctorCheck {
  const message = error instanceof ApsHttpError
    ? error.message
    : error instanceof Error
      ? error.message
      : "Request failed.";
  return fail(id, title, message, remediation);
}
