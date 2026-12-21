const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._\-+=/]+/gi, "Bearer [redacted]"],
  [
    /((?:access_token|refresh_token|client_secret|assertion|code_verifier|Authorization)\s*[:=]\s*"?)[^&\s"',}]+/gi,
    "$1[redacted]",
  ],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
];

export function redactSecrets(text: string): string {
  let result = text;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function containsSecretMaterial(text: string, secrets: string[]): boolean {
  return secrets.some((secret) => secret.length > 0 && text.includes(secret));
}
