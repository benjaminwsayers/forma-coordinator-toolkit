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

  constructor(status: number, path: string, message: string) {
    super("APS_HTTP_ERROR", message);
    this.name = "ApsHttpError";
    this.status = status;
    this.path = path;
  }
}
