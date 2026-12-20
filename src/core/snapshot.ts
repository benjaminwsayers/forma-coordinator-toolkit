import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SafetyError } from "./errors.js";

export interface DryRunPlan {
  dryRun: true;
  action: string;
  method: string;
  path: string;
  summary: string;
  body?: unknown;
}

export interface WriteExecutionRequest {
  plan: DryRunPlan;
  apply: boolean;
  confirm: () => Promise<boolean>;
  snapshotName: string;
  snapshotData: unknown;
  formaHome: string;
}

export interface WriteExecutionResult {
  applied: boolean;
  plan: DryRunPlan;
  snapshotPath?: string;
}

export function createDryRunPlan(input: {
  action: string;
  method: string;
  path: string;
  summary: string;
  body?: unknown;
}): DryRunPlan {
  const plan: DryRunPlan = {
    dryRun: true,
    action: input.action,
    method: input.method.toUpperCase(),
    path: input.path,
    summary: input.summary,
  };
  if (input.body !== undefined) {
    plan.body = input.body;
  }
  return plan;
}

export function savePreWriteSnapshot(
  formaHome: string,
  snapshotName: string,
  data: unknown,
): string {
  const directory = join(formaHome, "snapshots");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const safeName = snapshotName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const filePath = join(
    directory,
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${safeName}.json`,
  );
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  return filePath;
}

export async function prepareWrite(
  request: WriteExecutionRequest,
): Promise<WriteExecutionResult> {
  if (!request.apply) {
    return { applied: false, plan: request.plan };
  }

  const confirmed = await request.confirm();
  if (!confirmed) {
    throw new SafetyError("Write cancelled: interactive confirmation was not given.");
  }

  const snapshotPath = savePreWriteSnapshot(
    request.formaHome,
    request.snapshotName,
    request.snapshotData,
  );

  return {
    applied: true,
    plan: request.plan,
    snapshotPath,
  };
}
