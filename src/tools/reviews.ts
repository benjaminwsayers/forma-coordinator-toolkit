import { countByStatus } from "../core/aps/api.js";
import type {
  ReviewSummary,
  ReviewWorkflowSummary,
  StatusCounts,
} from "../core/aps/types.js";
import type { ToolContext } from "./types.js";

export interface ReviewListOptions {
  status?: string;
}

export interface ReviewListResult {
  projectId: string;
  summary: StatusCounts;
  reviews: ReviewSummary[];
}

export interface ReviewWorkflowListResult {
  projectId: string;
  summary: StatusCounts;
  workflows: ReviewWorkflowSummary[];
}

export async function listReviews(
  context: ToolContext,
  projectId: string,
  options: ReviewListOptions = {},
): Promise<ReviewListResult> {
  const [reviews, workflows] = await Promise.all([
    context.api.listReviews(projectId, { status: options.status }),
    context.api.listReviewWorkflows(projectId),
  ]);
  const enriched = reviews.map((review) => attachWorkflowDetails(review, workflows));
  return {
    projectId,
    summary: countByStatus(enriched),
    reviews: enriched,
  };
}

export async function listReviewWorkflows(
  context: ToolContext,
  projectId: string,
): Promise<ReviewWorkflowListResult> {
  const workflows = await context.api.listReviewWorkflows(projectId);
  return {
    projectId,
    summary: countByStatus(workflows),
    workflows,
  };
}

function attachWorkflowDetails(
  review: ReviewSummary,
  workflows: ReviewWorkflowSummary[],
): ReviewSummary {
  const workflow = review.workflowId
    ? workflows.find((item) => item.id === review.workflowId)
    : undefined;
  const currentStep = review.currentStepId
    ? (
        workflow?.steps.find((step) => step.id === review.currentStepId)
        ?? workflows
          .flatMap((item) => item.steps)
          .find((step) => step.id === review.currentStepId)
      )
    : undefined;

  return {
    ...review,
    workflowName: workflow?.name,
    currentStepName: currentStep?.name,
  };
}
