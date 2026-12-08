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
import {
  AiQualityReport,
  MediaItem,
  MetadataFieldValue,
  QUALITY_DIMENSIONS,
  QUALITY_DIMENSION_LABELS,
  QualityDimension,
  QualityIssue,
  RecommendedFix,
  WORKFLOW_STATE_LABELS,
  canEditMedia,
  readinessScoreOf,
} from '@ops/shared/domain';
import { AGE_RATINGS, UiBadgeComponent, UiScoreRingComponent, UiSlideDrawerComponent } from '@ops/shared/ui';

type DrawerStatus = 'idle' | 'loading' | 'ready' | 'error';

const TEXT_FIELDS = ['shortSynopsis', 'longSynopsis', 'ageRating'] as const;
const LIST_FIELDS = ['genres', 'subgenres', 'tags', 'keywords', 'highlights'] as const;

const FIELD_LABELS: Readonly<Partial<Record<keyof MediaItem, string>>> = {
  shortSynopsis: 'Short synopsis',
  longSynopsis: 'Long synopsis',
  genres: 'Genres',
  subgenres: 'Subgenres',
  tags: 'Tags',
  keywords: 'Keywords',
  highlights: 'Highlights',
  ageRating: 'Age rating',
  posterUrl: 'Poster',
  backdropUrl: 'Backdrop',
  seasons: 'Seasons',
  durationMinutes: 'Duration',
};

const isOneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

/** Turns a fix into a repository patch, or null when it cannot be applied safely. */
function patchFor(field: keyof MediaItem, value: MetadataFieldValue | undefined): MediaPatch | null {
  if (value === undefined) return null;
  if (typeof value === 'string') {
    if (!isOneOf(TEXT_FIELDS, field) || value.trim() === '') return null;
    if (field === 'ageRating') return isOneOf(AGE_RATINGS, value.trim()) ? { ageRating: value.trim() } : null;
    return { [field]: value.trim() };
  }
  if (!isOneOf(LIST_FIELDS, field) || value.length === 0) return null;
  return { [field]: value };
}

export interface IssueCard {
  issue: QualityIssue;
  fix: RecommendedFix | undefined;
  /** Present only when the fix can be applied automatically. */
  patch: MediaPatch | null;
}

/**
 * Advisory quality report for one catalogue item. The AI quality score is separate from the stored
 * `readinessScore` that gates the workflow. Applying a fix goes through the repository, so
 * service-layer permissions still decide, and it recomputes readiness from the corrected metadata.
 */
@Component({
  selector: 'ops-quality-report-drawer',
  imports: [UiSlideDrawerComponent, UiScoreRingComponent, UiBadgeComponent],
  templateUrl: './quality-report-drawer.html',
  styleUrl: './quality-report-drawer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QualityReportDrawer {
  private readonly ai = inject(AI_OPERATIONS_PORT);
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);
  private readonly config = inject(AiConfigStore);
  /** Bumped on every reset and every evaluation, so a late reply for another item is discarded. */
  private run = 0;

  readonly open = input.required<boolean>();
  readonly itemId = input<string | null>(null);

  readonly closed = output<void>();
  /** The advisory score, so the host list can show it. */
  readonly evaluated = output<{ id: string; score: number }>();

  protected readonly status = signal<DrawerStatus>('idle');
  protected readonly report = signal<AiQualityReport | null>(null);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  /** The issue whose fix is being previewed. */
  protected readonly reviewing = signal<string | null>(null);

  protected readonly mode = this.config.effectiveMode;
  protected readonly dimensionLabels = QUALITY_DIMENSION_LABELS;
  protected readonly item = computed(() => {
    const id = this.itemId();
    return id === null ? null : (this.repo.mediaItems().find((m) => m.id === id) ?? null);
  });
  protected readonly title = computed(() => {
    const it = this.item();
    return it ? `Quality: ${it.title}` : 'Quality report';
  });
  protected readonly canEdit = computed(() => {
    const it = this.item();
    return it !== null && canEditMedia(this.user.role(), it.workflowState);
  });
  protected readonly lockedReason = computed(() => {
    const it = this.item();
    return it ? `Your role cannot edit ${WORKFLOW_STATE_LABELS[it.workflowState]} content.` : '';
  });
  protected readonly fellBack = computed(() => this.mode() === 'byok' && this.report()?.source === 'mock');
  protected readonly cards = computed<IssueCard[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.issues.map((issue) => {
      const fix = r.recommendedFixes.find((f) => f.issueId === issue.id);
      return { issue, fix, patch: fix ? patchFor(issue.field, fix.suggestedValue) : null };
    });
  });
  protected readonly groups = computed(() =>
    QUALITY_DIMENSIONS.map((dimension) => ({
      dimension,
      cards: this.cards().filter((c) => c.issue.dimension === dimension),
    })).filter((g) => g.cards.length > 0),
  );

  constructor() {
    effect(() => {
      const open = this.open();
      const item = this.item();
      untracked(() => {
        if (open && item) void this.evaluate(item);
        else this.reset();
      });
    });
  }

  /** Suggestions and reports never outlive the item or drawer session they were made for. */
  private reset(): void {
    this.run++;
    this.status.set('idle');
    this.report.set(null);
    this.error.set('');
    this.notice.set('');
    this.reviewing.set(null);
  }

  private async evaluate(item: MediaItem): Promise<void> {
    const run = ++this.run;
    this.status.set('loading');
    this.report.set(null);
    this.error.set('');
    this.reviewing.set(null);
    try {
      const report = await this.ai.evaluateQuality(item, [...this.repo.mediaItems()]);
      if (run !== this.run) return;
      this.report.set(report);
      this.status.set('ready');
      this.evaluated.emit({ id: item.id, score: report.score });
    } catch {
      // The cause may carry vendor text, so only a fixed message is shown.
      if (run !== this.run) return;
      this.status.set('error');
      this.error.set('The quality check is unavailable right now. Nothing was changed.');
    }
  }

  protected retry(): void {
    const it = this.item();
    if (it) {
      this.notice.set('');
      void this.evaluate(it);
    }
  }

  protected fieldLabel(field: keyof MediaItem): string {
    return FIELD_LABELS[field] ?? field;
  }

  protected asList(v: MetadataFieldValue | undefined): string[] {
    return Array.isArray(v) ? v : v ? [v] : [];
  }

  protected currentValue(field: keyof MediaItem): MetadataFieldValue {
    const v = this.item()?.[field];
    return typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')) ? (v as MetadataFieldValue) : '';
  }

  protected isList(v: MetadataFieldValue | undefined): v is string[] {
    return Array.isArray(v);
  }

  protected review(card: IssueCard): void {
    this.reviewing.update((id) => (id === card.issue.id ? null : card.issue.id));
  }

  protected cancelReview(): void {
    this.reviewing.set(null);
  }

  protected dimensionScore(d: QualityDimension): number {
    return this.report()?.dimensions.find((x) => x.dimension === d)?.score ?? 100;
  }

  protected applyFix(card: IssueCard): void {
    const item = this.item();
    if (!item || !card.patch || !this.canEdit()) return;
    try {
      // The repository does not recompute readiness, so the corrected metadata is scored here.
      const corrected = { ...item, ...card.patch };
      this.repo.update(item.id, { ...card.patch, readinessScore: readinessScoreOf(corrected) });
      this.reviewing.set(null);
      // Updating the repository changes `item()`, which re-runs the evaluation through the effect.
      this.notice.set(`Applied: ${card.fix?.action ?? 'fix'}. The quality check was re-run.`);
    } catch (e) {
      this.notice.set(
        e instanceof PermissionDeniedError || e instanceof NotFoundError ? e.message : 'The fix could not be applied. Please try again.',
      );
    }
  }
}
