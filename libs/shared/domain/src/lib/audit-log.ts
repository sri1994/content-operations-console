import { UserRole } from './user-role';
import { WorkflowState } from './workflow-state';

export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'TRANSITION',
  'IMPORT',
  'RESET',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLogEntry {
  id: string;
  /** ISO 8601 timestamp. */
  at: string;
  actor: UserRole;
  action: AuditAction;
  mediaId?: string;
  summary: string;
  /** TRANSITION entries: the states moved between. */
  from?: WorkflowState;
  to?: WorkflowState;
  /** Reviewer note (rejections, quality-gate overrides). */
  note?: string;
  /** True when an ADMIN published below the readiness threshold. */
  overrodeGate?: boolean;
}
