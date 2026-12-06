export const WORKFLOW_STATES = ['DRAFT', 'IN_REVIEW', 'PUBLISHED'] as const;

export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const WORKFLOW_STATE_LABELS: Readonly<Record<WorkflowState, string>> = {
  DRAFT: 'Draft',
  IN_REVIEW: 'In Review',
  PUBLISHED: 'Published',
};
