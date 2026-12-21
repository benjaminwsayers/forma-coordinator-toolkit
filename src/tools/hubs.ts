import type { HubListFilters, HubSummary } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export async function listHubs(
  context: ToolContext,
  filters: HubListFilters = {},
): Promise<HubSummary[]> {
  return context.api.listHubs(filters);
}
