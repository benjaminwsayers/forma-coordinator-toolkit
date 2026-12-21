export class ToolkitError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ToolkitError";
    this.code = code;
  }
}

export class SafetyError extends ToolkitError {
  constructor(message: string) {
    super("SAFETY_BLOCKED", message);
    this.name = "SafetyError";
  }
}

export class AuthError extends ToolkitError {
  constructor(message: string) {
    super("AUTH_ERROR", message);
    this.name = "AuthError";
  }
}

export class ApsHttpError extends ToolkitError {
  readonly status: number;
  readonly path: string;

  constructor(
    status: number,
    path: string,
    message: string,
    code = "APS_HTTP_ERROR",
  ) {
    super(code, message);
    this.name = "ApsHttpError";
    this.status = status;
    this.path = path;
  }
}

export class ApsUnauthorizedError extends ApsHttpError {
  constructor(path: string, message: string) {
    super(401, path, message, "APS_UNAUTHORIZED");
    this.name = "ApsUnauthorizedError";
  }
}

export class ApsForbiddenError extends ApsHttpError {
  constructor(path: string, message: string) {
    super(403, path, message, "APS_FORBIDDEN");
    this.name = "ApsForbiddenError";
  }
}

export class ApsRateLimitError extends ApsHttpError {
  constructor(path: string, message: string) {
    super(429, path, message, "APS_RATE_LIMITED");
    this.name = "ApsRateLimitError";
  }
}

export function createApsHttpError(
  status: number,
  path: string,
  message: string,
): ApsHttpError {
  switch (status) {
    case 401:
      return new ApsUnauthorizedError(path, message);
    case 403:
      return new ApsForbiddenError(path, message);
    case 429:
      return new ApsRateLimitError(path, message);
    default:
      return new ApsHttpError(status, path, message);
  }
}
