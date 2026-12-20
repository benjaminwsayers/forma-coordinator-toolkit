import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { APS_AUTHORIZE_URL } from "../config.js";
import { AuthError } from "../errors.js";

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
}

export interface AuthorizeUrlInput {
  clientId: string;
  callbackUrl: string;
  scopes: string;
  state: string;
  codeChallenge: string;
}

export function createPkcePair(): PkcePair {
  const codeVerifier = base64Url(randomBytes(32));
  return {
    codeVerifier,
    codeChallenge: createCodeChallenge(codeVerifier),
    codeChallengeMethod: "S256",
  };
}

export function createCodeChallenge(codeVerifier: string): string {
  return base64Url(createHash("sha256").update(codeVerifier).digest());
}

export function createOAuthState(): string {
  return base64Url(randomBytes(24));
}

export function buildAuthorizeUrl(input: AuthorizeUrlInput): string {
  const url = new URL(APS_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.callbackUrl);
  url.searchParams.set("scope", input.scopes);
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export function assertStateMatch(expected: string, actual: string | null): void {
  if (!actual) {
    throw new AuthError("OAuth callback is missing the state parameter.");
  }

  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(actual);
  if (
    expectedBuf.length !== actualBuf.length ||
    !timingSafeEqual(expectedBuf, actualBuf)
  ) {
    throw new AuthError("OAuth state mismatch. Login was rejected.");
  }
}

function base64Url(buffer: Buffer): string {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}
