import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { URL } from "node:url";
import type { ToolkitConfig } from "../config.js";
import { AuthError } from "../errors.js";
import { exchangeAuthorizationCode } from "./oauth.js";
import {
  assertStateMatch,
  buildAuthorizeUrl,
  createOAuthState,
  createPkcePair,
} from "./pkce.js";
import { saveTokens, type StoredTokens } from "./token-store.js";

export interface LoginResult {
  tokens: StoredTokens;
  authorizeUrl: string;
}

export async function loginWithBrowser(
  config: ToolkitConfig,
  options?: {
    openBrowser?: boolean;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    log?: (message: string) => void;
  },
): Promise<LoginResult> {
  const log = options?.log ?? ((message: string) => console.error(message));
  const pkce = createPkcePair();
  const state = createOAuthState();
  const authorizeUrl = buildAuthorizeUrl({
    clientId: config.clientId,
    callbackUrl: config.callbackUrl,
    scopes: config.scopes,
    state,
    codeChallenge: pkce.codeChallenge,
  });

  const callback = new URL(config.callbackUrl);
  const code = await waitForCallback({
    hostname: callback.hostname,
    port: Number(callback.port || (callback.protocol === "https:" ? 443 : 80)),
    path: callback.pathname,
    expectedState: state,
    timeoutMs: options?.timeoutMs ?? 5 * 60_000,
    onReady: () => {
      log("Open this URL to sign in with Autodesk:");
      log(authorizeUrl);
      if (options?.openBrowser !== false) {
        openBrowser(authorizeUrl);
      }
    },
  });

  const tokens = await exchangeAuthorizationCode(
    config,
    { code, codeVerifier: pkce.codeVerifier },
    options?.fetchImpl ?? fetch,
  );
  saveTokens(config.formaHome, tokens);
  return { tokens, authorizeUrl };
}

function waitForCallback(input: {
  hostname: string;
  port: number;
  path: string;
  expectedState: string;
  timeoutMs: number;
  onReady: () => void;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      handleCallbackRequest(req, res, input)
        .then((code) => {
          if (code) {
            cleanup();
            resolve(code);
          }
        })
        .catch((error: unknown) => {
          cleanup();
          reject(error);
        });
    });

    const timer = setTimeout(() => {
      cleanup();
      reject(new AuthError("Login timed out waiting for the APS callback."));
    }, input.timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      server.close();
    };

    server.on("error", (error) => {
      cleanup();
      reject(error);
    });

    server.listen(input.port, input.hostname, () => {
      input.onReady();
    });
  });
}

async function handleCallbackRequest(
  req: IncomingMessage,
  res: ServerResponse,
  input: { path: string; expectedState: string },
): Promise<string | undefined> {
  const requestUrl = new URL(req.url ?? "/", "http://localhost");
  if (requestUrl.pathname !== input.path) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return undefined;
  }

  const error = requestUrl.searchParams.get("error");
  if (error) {
    writeHtml(res, 400, "Login failed. You can close this window.");
    throw new AuthError(`APS login failed: ${error}`);
  }

  try {
    assertStateMatch(input.expectedState, requestUrl.searchParams.get("state"));
  } catch (error) {
    writeHtml(res, 400, "Login failed state check. You can close this window.");
    throw error;
  }

  const code = requestUrl.searchParams.get("code");
  if (!code) {
    writeHtml(res, 400, "Login callback was missing a code.");
    throw new AuthError("OAuth callback is missing the authorization code.");
  }

  writeHtml(res, 200, "Forma toolkit login complete. You can close this window.");
  return code;
}

function writeHtml(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><html><body><p>${message}</p></body></html>`);
}

function openBrowser(url: string): void {
  const platform = process.platform;
  if (platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  if (platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}
