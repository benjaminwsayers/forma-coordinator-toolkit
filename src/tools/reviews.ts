import { countByStatus } from "../core/aps/api.js";
import type { ReviewSummary, StatusCounts } from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export interface ReviewListResult {
  projectId: string;
  summary: StatusCounts;
  reviews: ReviewSummary[];
}

export async function listReviews(
  context: ToolContext,
  projectId: string,
): Promise<ReviewListResult> {
  const reviews = await context.api.listReviews(projectId);
  return {
    projectId,
    summary: countByStatus(reviews),
    reviews,
  };
}
