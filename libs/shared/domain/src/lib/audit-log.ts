import { UserRole } from './user-role';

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
}
