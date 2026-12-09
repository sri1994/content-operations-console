import { UserRole } from './user-role';
import { WorkflowState } from './workflow-state';

/**
 * Single source of truth for who may move content between workflow states.
 * Keys are the current state; inner keys are the target state.
 */
const TRANSITIONS: Readonly<
  Record<WorkflowState, Partial<Record<WorkflowState, readonly UserRole[]>>>
> = {
  DRAFT: {
    IN_REVIEW: ['EDITOR', 'SENIOR_EDITOR', 'ADMIN'],
  },
  IN_REVIEW: {
    PUBLISHED: ['SENIOR_EDITOR', 'ADMIN'],
    DRAFT: ['SENIOR_EDITOR', 'ADMIN'],
  },
  PUBLISHED: {
    DRAFT: ['SENIOR_EDITOR', 'ADMIN'],
  },
};

const EDITABLE_STATES: Readonly<Record<UserRole, readonly WorkflowState[]>> = {
  EDITOR: ['DRAFT'],
  SENIOR_EDITOR: ['DRAFT', 'IN_REVIEW'],
  ADMIN: ['DRAFT', 'IN_REVIEW', 'PUBLISHED'],
};

export function canTransition(
  role: UserRole,
  from: WorkflowState,
  to: WorkflowState,
): boolean {
  return TRANSITIONS[from][to]?.includes(role) ?? false;
}

export function allowedTransitions(
  role: UserRole,
  from: WorkflowState,
): WorkflowState[] {
  return (Object.keys(TRANSITIONS[from]) as WorkflowState[]).filter((to) =>
    canTransition(role, from, to),
  );
}

export function canEditMedia(role: UserRole, state: WorkflowState): boolean {
  return EDITABLE_STATES[role].includes(state);
}

/** Who may save (set live) the home screen layout. */
export function canManageHomeLayout(role: UserRole): boolean {
  return role === 'SENIOR_EDITOR' || role === 'ADMIN';
}

export function canResetDemoData(role: UserRole): boolean {
  return role === 'ADMIN';
}
