import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AI_OPERATIONS_PORT, AiConfigStore, CatalogueRepositoryService, ToastStore } from '@ops/shared/data-access';
import { MediaItem } from '@ops/shared/domain';
import { UiBadgeComponent, UiScoreRingComponent } from '@ops/shared/ui';
import { EnhanceDrawer } from './enhance-drawer';
import { QualityReportDrawer } from './quality-report-drawer';

export type StudioDrawer = 'quality' | 'enhance';

/** AI Studio: pick a title to open its advisory quality report, or check the whole catalogue. */
@Component({
  selector: 'ops-ai-studio',
  imports: [UiBadgeComponent, UiScoreRingComponent, QualityReportDrawer, EnhanceDrawer],
  templateUrl: './ai-studio.html',
  styleUrl: './ai-studio.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiStudio {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly ai = inject(AI_OPERATIONS_PORT);
  private readonly config = inject(AiConfigStore);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastStore);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  /** Bumped when a new batch starts, so an older batch stops writing scores. */
  private batch = 0;

  protected readonly items = this.repo.mediaItems;
  protected readonly mode = this.config.effectiveMode;
  protected readonly selectedId = signal<string | null>(null);
  protected readonly drawerOpen = signal(false);
  protected readonly drawer = signal<StudioDrawer>('quality');
  /** Last advisory score per title. */
  protected readonly scores = signal<Readonly<Record<string, number>>>({});
  protected readonly checkingAll = signal(false);
  protected readonly progress = signal(0);
  protected readonly average = computed(() => {
    const values = Object.values(this.scores());
    return values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  });

  constructor() {
    // Deep link from other features: ?item=<id>&drawer=quality|enhance opens that drawer directly.
    effect(() => {
      const params = this.params();
      const id = params.get('item');
      const kind = params.get('drawer');
      if (id === null) return;
      untracked(() => {
        const drawer: StudioDrawer = kind === 'enhance' ? 'enhance' : 'quality';
        const item = this.repo.getById(id);
        if (item) this.open(item, drawer);
        else this.toast.show('That title no longer exists, so no AI Studio drawer was opened.', 'warning');
      });
    });
  }

  protected open(item: MediaItem, drawer: StudioDrawer = 'quality'): void {
    this.drawer.set(drawer);
    this.selectedId.set(item.id);
    this.drawerOpen.set(true);
  }

  protected close(): void {
    this.drawerOpen.set(false);
  }

  protected onEvaluated(e: { id: string; score: number }): void {
    this.scores.update((s) => ({ ...s, [e.id]: e.score }));
  }

  protected async checkAll(): Promise<void> {
    if (this.checkingAll()) return;
    const run = ++this.batch;
    const all = [...this.repo.mediaItems()];
    this.checkingAll.set(true);
    this.progress.set(0);
    for (const item of all) {
      try {
        const report = await this.ai.evaluateQuality(item, all);
        if (run !== this.batch) return;
        this.onEvaluated({ id: item.id, score: report.score });
      } catch {
        // One failed title must not stop the batch. It simply keeps no score.
        if (run !== this.batch) return;
      }
      this.progress.update((n) => n + 1);
    }
    this.checkingAll.set(false);
  }
}
