import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  MediaItem,
  WORKFLOW_STATES,
  WORKFLOW_STATE_LABELS,
  WorkflowActionOption,
  WorkflowState,
} from '@ops/shared/domain';
import {
  UiAuditTrailTimelineComponent,
  UiBadgeComponent,
  UiScoreRingComponent,
  UiWorkflowActionBarComponent,
  WorkflowActionSelection,
} from '@ops/shared/ui';
import { WorkflowEngineService } from '../workflow-engine.service';

type StateFilter = WorkflowState | 'ALL';

interface QueueRow {
  item: MediaItem;
  actions: WorkflowActionOption[];
}

interface QueueGroup {
  state: WorkflowState;
  label: string;
  rows: QueueRow[];
}

@Component({
  selector: 'ops-workflow-queue-page',
  imports: [UiAuditTrailTimelineComponent, UiBadgeComponent, UiScoreRingComponent, UiWorkflowActionBarComponent],
  templateUrl: './workflow-queue-page.html',
  styleUrl: './workflow-queue-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkflowQueuePage {
  protected readonly engine = inject(WorkflowEngineService);

  protected readonly filters: readonly StateFilter[] = ['ALL', ...WORKFLOW_STATES];
  protected readonly stateLabels = WORKFLOW_STATE_LABELS;
  protected readonly filter = signal<StateFilter>('ALL');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected readonly groups = computed<QueueGroup[]>(() => {
    const selected = this.filter();
    const rows = this.engine.items().map((item) => ({ item, actions: this.engine.actionsFor(item) }));
    return WORKFLOW_STATES.filter((s) => selected === 'ALL' || s === selected).map((state) => ({
      state,
      label: WORKFLOW_STATE_LABELS[state],
      rows: rows.filter((r) => r.item.workflowState === state),
    }));
  });

  protected readonly total = computed(() => this.groups().reduce((n, g) => n + g.rows.length, 0));

  protected count(state: StateFilter): number {
    const items = this.engine.items();
    return state === 'ALL' ? items.length : items.filter((i) => i.workflowState === state).length;
  }

  protected toggleHistory(id: string): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected onAction(item: MediaItem, selection: WorkflowActionSelection): void {
    const outcome = this.engine.perform(item.id, selection.option, selection.note);
    this.message.set(
      outcome.ok
        ? { kind: 'ok', text: `"${item.title}" moved to ${WORKFLOW_STATE_LABELS[outcome.item.workflowState]}.` }
        : { kind: 'error', text: outcome.message },
    );
  }
}
