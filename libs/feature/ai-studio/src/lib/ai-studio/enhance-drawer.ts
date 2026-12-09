import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import {
  AI_OPERATIONS_PORT,
  AiConfigStore,
  CatalogueRepositoryService,
  CurrentUserStore,
  MediaPatch,
  NotFoundError,
  PermissionDeniedError,
} from '@ops/shared/data-access';
import { AiMetadataCurrent, AiMetadataPatch, AiMetadataSuggestion, WORKFLOW_STATE_LABELS, canEditMedia } from '@ops/shared/domain';
import { AGE_RATINGS, AiGenerateRequest, AiPanelStatus, UiAiMetadataPanelComponent, UiSlideDrawerComponent } from '@ops/shared/ui';

/**
 * AI Enhance for one catalogue title: generate a metadata proposal, review it field by field, and
 * apply only what was accepted. Writes go through the repository, so service-layer permissions decide.
 */
@Component({
  selector: 'ops-enhance-drawer',
  imports: [UiSlideDrawerComponent, UiAiMetadataPanelComponent],
  template: `
    <ops-slide-drawer [open]="open() && item() !== null" [title]="title()" width="42rem" (closed)="closed.emit()">
      @if (item(); as it) {
        @if (!canEdit()) {
          <p class="locked" role="status">Your role cannot edit {{ stateLabel() }} content, so suggestions are read-only.</p>
        }
        <ops-ai-metadata-panel
          [title]="it.title"
          [current]="current()"
          [mode]="mode()"
          [status]="status()"
          [suggestion]="suggestion()"
          [errorMessage]="error()"
          [ageRatings]="ageRatings"
          [disabled]="!canEdit()"
          (generate)="generate($event)"
          (applied)="apply($event)"
        />
        @if (notice()) {
          <p class="notice" role="status">{{ notice() }}</p>
        }
      }
    </ops-slide-drawer>
  `,
  styles: `
    .locked,
    .notice {
      margin: 0 0 0.75rem;
      font-size: 0.8125rem;
      color: var(--bs-text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnhanceDrawer {
  private readonly ai = inject(AI_OPERATIONS_PORT);
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);
  private readonly config = inject(AiConfigStore);
  /** Bumped on every reset and request, so a late reply for another title is discarded. */
  private run = 0;

  readonly open = input.required<boolean>();
  readonly itemId = input<string | null>(null);
  readonly closed = output<void>();

  protected readonly ageRatings: readonly string[] = AGE_RATINGS;
  protected readonly mode = this.config.effectiveMode;
  protected readonly status = signal<AiPanelStatus>('idle');
  protected readonly suggestion = signal<AiMetadataSuggestion | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');

  protected readonly item = computed(() => {
    const id = this.itemId();
    return id === null ? null : (this.repo.mediaItems().find((m) => m.id === id) ?? null);
  });
  protected readonly title = computed(() => {
    const it = this.item();
    return it ? `AI Enhance: ${it.title}` : 'AI Enhance';
  });
  protected readonly stateLabel = computed(() => {
    const it = this.item();
    return it ? WORKFLOW_STATE_LABELS[it.workflowState] : '';
  });
  protected readonly canEdit = computed(() => {
    const it = this.item();
    return it !== null && canEditMedia(this.user.role(), it.workflowState);
  });
  protected readonly current = computed<AiMetadataCurrent>(() => {
    const it = this.item();
    if (!it) return {};
    return {
      shortSynopsis: it.shortSynopsis,
      longSynopsis: it.longSynopsis,
      genres: it.genres,
      subgenres: it.subgenres,
      tags: it.tags,
      keywords: it.keywords,
      highlights: it.highlights,
      ageRating: it.ageRating,
    };
  });

  constructor() {
    effect(() => {
      // A different title or a closed drawer drops any proposal made for the previous one.
      this.open();
      this.itemId();
      untracked(() => this.reset());
    });
  }

  private reset(): void {
    this.run++;
    this.status.set('idle');
    this.suggestion.set(null);
    this.error.set('');
    this.notice.set('');
  }

  protected async generate(request: AiGenerateRequest): Promise<void> {
    const it = this.item();
    if (!it || !this.canEdit()) return;
    const run = ++this.run;
    this.status.set('loading');
    this.suggestion.set(null);
    this.error.set('');
    this.notice.set('');
    try {
      const suggestion = await this.ai.generateMetadata({
        title: it.title,
        type: it.type,
        ...(it.releaseYear > 0 ? { releaseYear: it.releaseYear } : {}),
        ...(it.durationMinutes > 0 ? { durationMinutes: it.durationMinutes } : {}),
        ...(request.notes ? { hints: request.notes } : {}),
        tone: request.tone,
      });
      if (run !== this.run) return;
      this.suggestion.set(suggestion);
      this.status.set('ready');
    } catch {
      // The cause may carry vendor text, so only a fixed message is shown.
      if (run !== this.run) return;
      this.status.set('error');
      this.error.set('AI suggestions are unavailable right now. Nothing was changed.');
    }
  }

  protected apply(patch: AiMetadataPatch): void {
    const it = this.item();
    if (!it || !this.canEdit()) return;
    const { ageRating, ...rest } = patch;
    const media: MediaPatch = { ...rest };
    let skipped = '';
    if (ageRating !== undefined) {
      if (this.ageRatings.includes(ageRating)) media.ageRating = ageRating;
      else skipped = ` Age rating "${ageRating}" is not a catalogue rating, so it was not applied.`;
    }
    try {
      this.repo.update(it.id, media);
      this.suggestion.set(null);
      this.status.set('idle');
      this.notice.set(`Applied ${Object.keys(media).length} field(s) to "${it.title}".${skipped}`);
    } catch (e) {
      this.notice.set(
        e instanceof PermissionDeniedError || e instanceof NotFoundError ? e.message : 'The changes could not be applied. Please try again.',
      );
    }
  }
}
