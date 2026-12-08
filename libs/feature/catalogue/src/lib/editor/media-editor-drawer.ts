import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  CatalogueRepositoryService,
  CurrentUserStore,
  NotFoundError,
  PermissionDeniedError,
  WorkflowRuleError,
} from '@ops/shared/data-access';
import {
  MEDIA_TYPES,
  MediaItem,
  WORKFLOW_STATE_LABELS,
  canEditMedia,
  transitionHistory,
  workflowActionsFor,
} from '@ops/shared/domain';
import {
  AGE_RATINGS,
  UiAuditTrailTimelineComponent,
  UiConfirmDialogComponent,
  UiSlideDrawerComponent,
  UiWorkflowActionBarComponent,
  WorkflowActionSelection,
} from '@ops/shared/ui';
import {
  MIN_YEAR,
  applyTypeRules,
  createMediaForm,
  maxYear,
  toPayload,
  totalEpisodeMinutes,
} from './media-form';
import { SeasonEpisodeManager } from './season-episode-manager';

/** Create (item = null) or edit a media item. Opens read-only when the role may not edit the item's state. */
@Component({
  selector: 'ops-media-editor-drawer',
  imports: [
    ReactiveFormsModule,
    UiSlideDrawerComponent,
    UiConfirmDialogComponent,
    UiWorkflowActionBarComponent,
    UiAuditTrailTimelineComponent,
    SeasonEpisodeManager,
  ],
  templateUrl: './media-editor-drawer.html',
  styleUrl: './media-editor-drawer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaEditorDrawer {
  private readonly fb = inject(FormBuilder);
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);
  private subs = new Subscription();

  readonly open = input.required<boolean>();
  /** The item to edit, or null to create. */
  readonly item = input<MediaItem | null>(null);

  readonly closed = output<void>();
  readonly saved = output<MediaItem>();
  readonly deleted = output<string>();
  /** Emitted with the updated item after a workflow action, so the host can refresh `item`. */
  readonly transitioned = output<MediaItem>();

  protected readonly mediaTypes = MEDIA_TYPES;
  protected readonly ageRatings = AGE_RATINGS;
  protected readonly minYear = MIN_YEAR;
  protected readonly maxYear = maxYear();
  protected readonly stateLabels = WORKFLOW_STATE_LABELS;

  protected form = createMediaForm(this.fb);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmDelete = signal(false);
  protected readonly submitted = signal(false);

  readonly readOnly = computed(() => {
    const it = this.item();
    return !canEditMedia(this.user.role(), it?.workflowState ?? 'DRAFT');
  });
  protected readonly isEdit = computed(() => this.item() !== null);
  protected readonly title = computed(() => {
    const it = this.item();
    return it ? (this.readOnly() ? `View: ${it.title}` : `Edit: ${it.title}`) : 'New title';
  });
  protected readonly isSeries = signal(false);
  protected readonly workflowActions = computed(() => {
    const it = this.item();
    return it ? workflowActionsFor(this.user.role(), it.workflowState, it.readinessScore) : [];
  });
  protected readonly history = computed(() => {
    const it = this.item();
    return it ? transitionHistory(this.repo.auditLogs(), it.id) : [];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.subs.unsubscribe());
    // Rebuild the form whenever the drawer opens or the item / role changes.
    effect(() => {
      if (!this.open()) return;
      const item = this.item();
      const readOnly = this.readOnly();
      untracked(() => this.reset(item, readOnly));
    });
  }

  private reset(item: MediaItem | null, readOnly: boolean): void {
    this.form = createMediaForm(this.fb, item ?? undefined);
    this.error.set(null);
    this.submitted.set(false);
    this.confirmDelete.set(false);
    // Existing items keep their type: switching would silently discard seasons.
    if (item) this.form.controls.type.disable({ emitEvent: false });
    applyTypeRules(this.form);
    this.syncDerived();
    this.subs.unsubscribe();
    this.subs = new Subscription();
    this.subs.add(
      this.form.controls.type.valueChanges.subscribe(() => {
        applyTypeRules(this.form);
        this.syncDerived();
      }),
    );
    this.subs.add(this.form.valueChanges.subscribe(() => this.syncDerived()));
    if (readOnly) this.form.disable({ emitEvent: false });
  }

  private syncDerived(): void {
    const v = this.form.getRawValue();
    this.isSeries.set(v.type === 'SERIES');
    const total = totalEpisodeMinutes(v.seasons);
    // The control is disabled for SERIES; mirror the derived value so the field displays it.
    if (v.type === 'SERIES' && v.durationMinutes !== total) {
      this.form.controls.durationMinutes.setValue(total, { emitEvent: false });
    }
  }

  protected showError(name: 'title' | 'shortSynopsis' | 'genres' | 'ageRating' | 'releaseYear' | 'durationMinutes'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected save(): void {
    if (this.readOnly()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.error.set('Fix the highlighted fields before saving.');
      return;
    }
    try {
      const payload = toPayload(this.form);
      const current = this.item();
      const result = current ? this.repo.update(current.id, payload) : this.repo.create(payload);
      this.error.set(null);
      this.saved.emit(result);
    } catch (e) {
      this.error.set(this.message(e));
    }
  }

  protected onWorkflowAction(selection: WorkflowActionSelection): void {
    const current = this.item();
    if (!current) return;
    try {
      const updated = this.repo.transition(current.id, selection.option.to, {
        note: selection.note,
        overrideGate: selection.option.overrideGate,
      });
      this.error.set(null);
      this.transitioned.emit(updated);
    } catch (e) {
      this.error.set(this.message(e));
    }
  }

  protected requestDelete(): void {
    if (!this.readOnly() && this.isEdit()) this.confirmDelete.set(true);
  }

  protected doDelete(): void {
    const current = this.item();
    if (!current) return;
    try {
      this.repo.remove(current.id);
      this.confirmDelete.set(false);
      this.deleted.emit(current.id);
    } catch (e) {
      this.confirmDelete.set(false);
      this.error.set(this.message(e));
    }
  }

  private message(e: unknown): string {
    if (e instanceof PermissionDeniedError || e instanceof NotFoundError || e instanceof WorkflowRuleError) {
      return e.message;
    }
    return 'Something went wrong. Please try again.';
  }
}
