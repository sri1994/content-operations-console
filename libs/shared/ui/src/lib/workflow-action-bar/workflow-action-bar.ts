import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { WorkflowAction, WorkflowActionOption } from '@ops/shared/domain';

export interface WorkflowActionSelection {
  option: WorkflowActionOption;
  /** Trimmed, non-blank when the option requires a note. */
  note?: string;
}

let nextId = 0;

/** Shows the actions the active role may take and collects the mandatory note when one is required. Pure presentation. */
@Component({
  selector: 'ops-workflow-action-bar',
  templateUrl: './workflow-action-bar.html',
  styleUrl: './workflow-action-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiWorkflowActionBarComponent {
  readonly actions = input.required<readonly WorkflowActionOption[]>();
  readonly disabled = input<boolean>(false);

  readonly actionSelected = output<WorkflowActionSelection>();

  protected readonly uid = `wab-${nextId++}`;
  private readonly pendingAction = signal<WorkflowAction | null>(null);
  protected readonly note = signal('');

  /** The action awaiting a note; cleared automatically if it is no longer offered. */
  protected readonly pending = computed(() => {
    const key = this.pendingAction();
    return this.actions().find((a) => a.action === key && a.blockedReason === null) ?? null;
  });
  protected readonly noteValid = computed(() => this.note().trim().length > 0);

  protected choose(option: WorkflowActionOption): void {
    if (this.disabled() || option.blockedReason !== null) return;
    if (option.requiresNote) {
      this.note.set('');
      this.pendingAction.set(option.action);
      return;
    }
    this.actionSelected.emit({ option });
  }

  protected onNote(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement) this.note.set(target.value);
  }

  protected confirm(): void {
    const option = this.pending();
    if (!option || this.disabled() || !this.noteValid()) return;
    this.actionSelected.emit({ option, note: this.note().trim() });
    this.cancel();
  }

  protected cancel(): void {
    this.pendingAction.set(null);
    this.note.set('');
  }
}
