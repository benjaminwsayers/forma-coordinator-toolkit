import type { HubSummary } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export async function listHubs(context: ToolContext): Promise<HubSummary[]> {
  return context.api.listHubs();
}
