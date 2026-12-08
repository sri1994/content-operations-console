import { AuditLogEntry } from './audit-log';
import { UserRole } from './user-role';
import { WorkflowState } from './workflow-state';
import { allowedTransitions, canTransition } from './workflow-permissions';

/** Minimum metadata readiness required to publish without an ADMIN override. */
export const READINESS_THRESHOLD = 60;

export const TRANSITION_DENIALS = [
  'INVALID_TRANSITION',
  'ROLE_NOT_ALLOWED',
  'NOTE_REQUIRED',
  'READINESS_TOO_LOW',
] as const;
export type TransitionDenial = (typeof TRANSITION_DENIALS)[number];

export interface TransitionRequest {
  role: UserRole;
  from: WorkflowState;
  to: WorkflowState;
  readinessScore: number;
  /** Reviewer note. Mandatory for rejections and for quality-gate overrides. */
  note?: string | null;
  /** ADMIN only: publish despite a readiness score below the threshold. */
  overrideGate?: boolean;
}

export type TransitionEvaluation =
  | { ok: true; overrodeGate: boolean }
  | { ok: false; denial: TransitionDenial };

/** IN_REVIEW -> DRAFT is a rejection and always needs a reviewer note. */
const isRejection = (from: WorkflowState, to: WorkflowState): boolean =>
  from === 'IN_REVIEW' && to === 'DRAFT';

const isGated = (to: WorkflowState, readinessScore: number): boolean =>
  to === 'PUBLISHED' && !(readinessScore >= READINESS_THRESHOLD);

/** Pure rule check shared by the service layer and the UI. Order: transition, role, gate, note. */
export function evaluateTransition(req: TransitionRequest): TransitionEvaluation {
  const { role, from, to } = req;
  // ADMIN holds every defined transition, so it is the reference for "does this transition exist".
  if (!allowedTransitions('ADMIN', from).includes(to)) {
    return { ok: false, denial: 'INVALID_TRANSITION' };
  }
  if (!canTransition(role, from, to)) {
    return { ok: false, denial: 'ROLE_NOT_ALLOWED' };
  }
  const gated = isGated(to, req.readinessScore);
  if (gated && !(req.overrideGate === true && role === 'ADMIN')) {
    return { ok: false, denial: 'READINESS_TOO_LOW' };
  }
  if ((gated || isRejection(from, to)) && !req.note?.trim()) {
    return { ok: false, denial: 'NOTE_REQUIRED' };
  }
  return { ok: true, overrodeGate: gated };
}

export const WORKFLOW_ACTIONS = ['SUBMIT', 'APPROVE', 'REJECT', 'REVERT'] as const;
export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];

export interface WorkflowActionOption {
  action: WorkflowAction;
  to: WorkflowState;
  label: string;
  /** A non-blank note must accompany the action. */
  requiresNote: boolean;
  /** The action publishes below the threshold and must be sent with `overrideGate`. */
  overrideGate: boolean;
  /** Set when the role may take the action but it is currently blocked. */
  blockedReason: string | null;
}

const ACTION_BY_TRANSITION: Readonly<
  Record<WorkflowState, Partial<Record<WorkflowState, WorkflowAction>>>
> = {
  DRAFT: { IN_REVIEW: 'SUBMIT' },
  IN_REVIEW: { PUBLISHED: 'APPROVE', DRAFT: 'REJECT' },
  PUBLISHED: { DRAFT: 'REVERT' },
};

const ACTION_LABELS: Readonly<Record<WorkflowAction, string>> = {
  SUBMIT: 'Submit for review',
  APPROVE: 'Approve & publish',
  REJECT: 'Reject',
  REVERT: 'Revert to draft',
};

/** The next actions `role` may take on content in `from`, derived from the single transition table. */
export function workflowActionsFor(
  role: UserRole,
  from: WorkflowState,
  readinessScore: number,
): WorkflowActionOption[] {
  return allowedTransitions(role, from).flatMap((to) => {
    const action = ACTION_BY_TRANSITION[from][to];
    if (!action) return [];
    const gated = isGated(to, readinessScore);
    const canOverride = gated && role === 'ADMIN';
    return [
      {
        action,
        to,
        label: canOverride ? `${ACTION_LABELS[action]} (override)` : ACTION_LABELS[action],
        requiresNote: isRejection(from, to) || canOverride,
        overrideGate: canOverride,
        blockedReason:
          gated && !canOverride
            ? `Readiness ${Math.round(readinessScore)} is below ${READINESS_THRESHOLD}; an admin must override`
            : null,
      },
    ];
  });
}

/** Transition entries for one media item, oldest first. */
export function transitionHistory(
  logs: readonly AuditLogEntry[],
  mediaId: string,
): AuditLogEntry[] {
  return logs
    .filter((l) => l.action === 'TRANSITION' && l.mediaId === mediaId)
    .sort((a, b) => a.at.localeCompare(b.at));
}
