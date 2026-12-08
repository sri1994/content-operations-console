import { Injectable, inject } from '@angular/core';
import {
  CatalogueRepositoryService,
  CurrentUserStore,
  NotFoundError,
  PermissionDeniedError,
  WorkflowRuleError,
} from '@ops/shared/data-access';
import {
  AuditLogEntry,
  MediaItem,
  TransitionDenial,
  WorkflowActionOption,
  transitionHistory,
  workflowActionsFor,
} from '@ops/shared/domain';

export type WorkflowOutcome =
  | { ok: true; item: MediaItem }
  | { ok: false; denial: TransitionDenial | 'NOT_FOUND' | 'UNKNOWN'; message: string };

/**
 * Editorial workflow facade. Rules live in `@ops/shared/domain`; enforcement and persistence live in
 * `CatalogueRepositoryService`. This service turns them into view models and non-throwing outcomes.
 */
@Injectable({ providedIn: 'root' })
export class WorkflowEngineService {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);

  readonly role = this.user.role;
  readonly items = this.repo.mediaItems;

  /** Actions the active role may take on `item` (blocked ones carry a reason). */
  actionsFor(item: MediaItem): WorkflowActionOption[] {
    return workflowActionsFor(this.user.role(), item.workflowState, item.readinessScore);
  }

  /** State changes for one item, oldest first. Reads signals, so call it from a computed or template. */
  historyFor(mediaId: string): AuditLogEntry[] {
    return transitionHistory(this.repo.auditLogs(), mediaId);
  }

  /** Applies `option` to the item. The repository re-validates role, note and quality gate. */
  perform(mediaId: string, option: WorkflowActionOption, note?: string): WorkflowOutcome {
    try {
      const item = this.repo.transition(mediaId, option.to, { note, overrideGate: option.overrideGate });
      return { ok: true, item };
    } catch (e) {
      if (e instanceof WorkflowRuleError) return { ok: false, denial: e.denial, message: e.message };
      if (e instanceof PermissionDeniedError) return { ok: false, denial: e.denial ?? 'ROLE_NOT_ALLOWED', message: e.message };
      if (e instanceof NotFoundError) return { ok: false, denial: 'NOT_FOUND', message: e.message };
      return { ok: false, denial: 'UNKNOWN', message: 'Something went wrong. Please try again.' };
    }
  }
}
