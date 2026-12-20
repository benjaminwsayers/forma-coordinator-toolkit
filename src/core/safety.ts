import { SafetyError } from "./errors.js";

const READ_METHODS = new Set(["GET", "HEAD"]);

export interface SafetyGuardOptions {
  allowWrites?: boolean;
}

export class SafetyGuard {
  readonly allowWrites: boolean;

  constructor(options: SafetyGuardOptions = {}) {
    this.allowWrites = options.allowWrites === true;
  }

  isReadMethod(method: string): boolean {
    return READ_METHODS.has(method.trim().toUpperCase());
  }

  assertRequestAllowed(method: string, path: string): void {
    if (this.isReadMethod(method)) {
      return;
    }

    if (!this.allowWrites) {
      throw new SafetyError(
        `Blocked ${method.toUpperCase()} ${path}. This toolkit is read-only by default. Writes require an explicit unlock, a dry-run plan, --apply, interactive confirmation, and a local pre-write snapshot.`,
      );
    }
  }
}

export function createSafetyGuard(allowWrites = false): SafetyGuard {
  return new SafetyGuard({ allowWrites });
}
